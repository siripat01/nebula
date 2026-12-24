package controller

import (
	"context"
	"reflect"
	"strings"
	"testing"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/cache"
	"sigs.k8s.io/controller-runtime/pkg/client"
	metricsserver "sigs.k8s.io/controller-runtime/pkg/metrics/server"
)

func TestPodToModelDeployment(t *testing.T) {
	tests := []struct {
		name   string
		labels map[string]string
		want   []ctrl.Request
	}{
		{"model server pod", map[string]string{deploymentLabel: "chat"}, []ctrl.Request{
			{NamespacedName: types.NamespacedName{Namespace: "team-a", Name: "chat"}},
		}},
		{"some other pod", map[string]string{"app": "web"}, nil},
		{"no labels", nil, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			pod := &corev1.Pod{ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "chat-abc-1", Labels: tt.labels}}
			if got := podToModelDeployment(context.Background(), pod); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("podToModelDeployment = %v, want %v", got, tt.want)
			}
		})
	}
}

// TestManagerReconcilesOnEvents never calls Reconcile. It changes objects, as
// people and Kubernetes would, and waits for the manager's watches to react.
func TestManagerReconcilesOnEvents(t *testing.T) {
	f := newFixture(t)

	cacheOptions := CacheOptions()
	cacheOptions.DefaultNamespaces = map[string]cache.Config{f.key.Namespace: {}}
	mgr, err := ctrl.NewManager(restConfig, ctrl.Options{
		Scheme:                 NewScheme(),
		Cache:                  cacheOptions,
		Metrics:                metricsserver.Options{BindAddress: "0"},
		HealthProbeBindAddress: "0",
	})
	if err != nil {
		t.Fatal(err)
	}
	r := &ModelDeploymentReconciler{Client: mgr.GetClient(), Profile: testProfile(t)}
	if err := r.SetupWithManager(mgr); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan error, 1)
	go func() { stopped <- mgr.Start(ctx) }()
	t.Cleanup(func() {
		cancel()
		if err := <-stopped; err != nil {
			t.Errorf("manager: %v", err)
		}
	})

	exists := func(obj client.Object) func() bool {
		return func() bool { return k8s.Get(f.ctx, f.key, obj) == nil }
	}
	hasStatus := func(phase, message string) func() bool {
		return func() bool {
			s := f.modelDeployment().Status
			return s.Phase == phase && strings.Contains(s.Message, message)
		}
	}

	// For: the ModelDeployment itself.
	eventually(t, "a new ModelDeployment gets a Deployment: watch it with For", exists(&appsv1.Deployment{}))
	eventually(t, "status becomes Pending", hasStatus(phasePending, "0/1"))

	// Owns: the Deployment and the Service.
	f.setDeploymentStatus(allReady(f.deployment()))
	eventually(t, "the Deployment is ready, so status becomes Ready: watch it with Owns", hasStatus(phaseReady, "1/1"))

	var svc corev1.Service
	if err := k8s.Get(f.ctx, f.key, &svc); err != nil {
		t.Fatal(err)
	}
	oldUID := svc.UID
	if err := k8s.Delete(f.ctx, &svc); err != nil && !apierrors.IsNotFound(err) {
		t.Fatal(err)
	}
	eventually(t, "a deleted Service comes back: watch it with Owns", func() bool {
		var svc corev1.Service
		return k8s.Get(f.ctx, f.key, &svc) == nil && svc.UID != oldUID
	})

	// Watches: pods, through podToModelDeployment.
	f.createCrashingPod()
	eventually(t, "a crashing pod makes status Failed: watch pods with Watches", hasStatus(phaseFailed, "chat-1: CrashLoopBackOff"))
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(50 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("did not happen within 5s: %s", what)
}
