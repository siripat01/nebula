package controller

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// These tests call Reconcile by hand, as the manager would after an event,
// and check what it left in the API server.

type fixture struct {
	t   *testing.T
	ctx context.Context
	r   *ModelDeploymentReconciler
	key types.NamespacedName
}

// newFixture creates a ModelDeployment "chat" with replicas.min 1 in a fresh
// namespace. Nothing is reconciled yet.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	needAPIServer(t)
	f := &fixture{
		t:   t,
		ctx: context.Background(),
		r:   &ModelDeploymentReconciler{Client: k8s, Profile: testProfile(t)},
		key: types.NamespacedName{Namespace: newNamespace(t), Name: "chat"},
	}
	md := &nebulav1alpha1.ModelDeployment{
		ObjectMeta: metav1.ObjectMeta{Namespace: f.key.Namespace, Name: f.key.Name},
		Spec: nebulav1alpha1.ModelDeploymentSpec{
			Model:    "qwen-0.5b",
			Runtime:  "vllm",
			Tier:     "interactive",
			Pool:     "kind-local/default",
			Replicas: nebulav1alpha1.ReplicaRange{Min: 1, Max: 2},
			SLO:      nebulav1alpha1.SLO{TTFTP95Ms: 800},
		},
	}
	if err := k8s.Create(f.ctx, md); err != nil {
		t.Fatal(err)
	}
	return f
}

func (f *fixture) reconcile() {
	f.t.Helper()
	if _, err := f.r.Reconcile(f.ctx, ctrl.Request{NamespacedName: f.key}); err != nil {
		f.t.Fatalf("Reconcile: %v", err)
	}
}

func (f *fixture) modelDeployment() *nebulav1alpha1.ModelDeployment {
	f.t.Helper()
	var md nebulav1alpha1.ModelDeployment
	if err := k8s.Get(f.ctx, f.key, &md); err != nil {
		f.t.Fatal(err)
	}
	return &md
}

func (f *fixture) deployment() *appsv1.Deployment {
	f.t.Helper()
	var dep appsv1.Deployment
	if err := k8s.Get(f.ctx, f.key, &dep); err != nil {
		f.t.Fatal(err)
	}
	return &dep
}

// setDeploymentStatus plays the Deployment controller, which envtest does
// not run: it changes the Deployment's status as if pods had started.
func (f *fixture) setDeploymentStatus(change func(*appsv1.DeploymentStatus)) {
	f.t.Helper()
	dep := f.deployment()
	change(&dep.Status)
	if err := k8s.Status().Update(f.ctx, dep); err != nil {
		f.t.Fatal(err)
	}
}

// allReady makes every wanted pod of the current spec ready.
func allReady(dep *appsv1.Deployment) func(*appsv1.DeploymentStatus) {
	return func(s *appsv1.DeploymentStatus) {
		n := *dep.Spec.Replicas
		s.ObservedGeneration = dep.Generation
		s.Replicas, s.UpdatedReplicas, s.ReadyReplicas, s.AvailableReplicas = n, n, n, n
	}
}

// createCrashingPod adds a pod of the Deployment whose container keeps crashing.
func (f *fixture) createCrashingPod() {
	f.t.Helper()
	pod := &corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Namespace: f.key.Namespace,
			Name:      "chat-1",
			Labels:    map[string]string{deploymentLabel: "chat"},
		},
		Spec: corev1.PodSpec{Containers: []corev1.Container{{Name: "model-server", Image: "x"}}},
	}
	if err := k8s.Create(f.ctx, pod); err != nil {
		f.t.Fatal(err)
	}
	pod.Status.ContainerStatuses = []corev1.ContainerStatus{{
		Name:  "model-server",
		State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: "CrashLoopBackOff"}},
	}}
	if err := k8s.Status().Update(f.ctx, pod); err != nil {
		f.t.Fatal(err)
	}
}

func (f *fixture) wantStatus(phase, message string) *nebulav1alpha1.ModelDeployment {
	f.t.Helper()
	md := f.modelDeployment()
	if md.Status.Phase != phase || !strings.Contains(md.Status.Message, message) {
		f.t.Errorf("status = %s %q, want %s and a message with %q", md.Status.Phase, md.Status.Message, phase, message)
	}
	if md.Status.ObservedGeneration != md.Generation {
		f.t.Errorf("observedGeneration = %d, want %d", md.Status.ObservedGeneration, md.Generation)
	}
	return md
}

func TestReconcileCreatesTheDeploymentAndService(t *testing.T) {
	f := newFixture(t)
	f.reconcile()

	dep := f.deployment()
	if len(dep.OwnerReferences) != 1 || dep.OwnerReferences[0].Name != "chat" {
		t.Errorf("deployment owners = %+v, want the ModelDeployment", dep.OwnerReferences)
	}
	if !slices.ContainsFunc(dep.ManagedFields, func(m metav1.ManagedFieldsEntry) bool {
		return m.Manager == fieldOwner && m.Operation == metav1.ManagedFieldsOperationApply
	}) {
		t.Errorf("no server-side apply by %s in managedFields", fieldOwner)
	}

	var svc corev1.Service
	if err := k8s.Get(f.ctx, f.key, &svc); err != nil {
		t.Fatalf("service: %v", err)
	}

	md := f.wantStatus(phasePending, "0/1")
	if want := "http://chat." + f.key.Namespace + ".svc"; md.Status.Endpoint != want {
		t.Errorf("endpoint = %q, want %q", md.Status.Endpoint, want)
	}
}

func TestReconcilePendingToReady(t *testing.T) {
	f := newFixture(t)
	f.reconcile()
	f.wantStatus(phasePending, "0/1")

	f.setDeploymentStatus(allReady(f.deployment()))
	f.reconcile()

	md := f.wantStatus(phaseReady, "1/1")
	if md.Status.ReadyReplicas != 1 {
		t.Errorf("readyReplicas = %d, want 1", md.Status.ReadyReplicas)
	}
}

func TestReconcileFailsOnProgressDeadline(t *testing.T) {
	f := newFixture(t)
	f.reconcile()

	f.setDeploymentStatus(func(s *appsv1.DeploymentStatus) {
		s.Conditions = []appsv1.DeploymentCondition{{
			Type:    appsv1.DeploymentProgressing,
			Status:  corev1.ConditionFalse,
			Reason:  "ProgressDeadlineExceeded",
			Message: `ReplicaSet "chat-abc" has timed out progressing.`,
		}}
	})
	f.reconcile()

	f.wantStatus(phaseFailed, "timed out progressing")
}

// The pods are found through the Deployment's selector, so this also checks
// that Reconcile lists the right pods.
func TestReconcileFailsOnACrashingPod(t *testing.T) {
	f := newFixture(t)
	f.reconcile()

	f.createCrashingPod()
	f.reconcile()

	f.wantStatus(phaseFailed, "chat-1: CrashLoopBackOff")
}

func TestReconcileRollsOutASpecEdit(t *testing.T) {
	f := newFixture(t)
	f.reconcile()
	f.setDeploymentStatus(allReady(f.deployment()))
	f.reconcile()
	f.wantStatus(phaseReady, "1/1")

	md := f.modelDeployment()
	md.Spec.Model = "llama-1b"
	if err := k8s.Update(f.ctx, md); err != nil {
		t.Fatal(err)
	}
	f.reconcile()

	args := f.deployment().Spec.Template.Spec.Containers[0].Args
	if !slices.Contains(args, "--model=llama-1b") {
		t.Errorf("deployment args = %q, want the new model", args)
	}
	// The old pod is still ready, but it runs the old model.
	if got := f.modelDeployment(); got.Status.Phase == phaseReady {
		t.Errorf("phase = Ready right after an edit, before the new pods are up")
	}
	f.wantStatus(phaseScaling, "1/1") // observedGeneration moved to 2 as well

	f.setDeploymentStatus(allReady(f.deployment()))
	f.reconcile()
	f.wantStatus(phaseReady, "1/1")
}

func TestReconcileRecreatesADeletedDeployment(t *testing.T) {
	f := newFixture(t)
	f.reconcile()

	if err := k8s.Delete(f.ctx, f.deployment()); err != nil {
		t.Fatal(err)
	}
	f.reconcile()

	f.deployment() // fails the test if it is not there
}

// The API server skips a write that changes nothing, so the resource version
// cannot show an unneeded status update. Count the updates instead.
func TestReconcileTwiceWritesNothing(t *testing.T) {
	f := newFixture(t)
	statusWrites := 0
	f.r.Client = interceptor.NewClient(k8s, interceptor.Funcs{
		SubResourceUpdate: func(ctx context.Context, c client.Client, sub string, obj client.Object, opts ...client.SubResourceUpdateOption) error {
			statusWrites++
			return c.SubResource(sub).Update(ctx, obj, opts...)
		},
	})
	f.reconcile()
	depVersion := f.deployment().ResourceVersion
	if statusWrites != 1 {
		t.Fatalf("first reconcile wrote status %d times, want 1", statusWrites)
	}

	f.reconcile()

	if statusWrites != 1 {
		t.Error("the second reconcile wrote the status again: write it only when it changed")
	}
	if got := f.deployment().ResourceVersion; got != depVersion {
		t.Error("the second reconcile changed the Deployment")
	}
}

func TestReconcileIgnoresAGoneModelDeployment(t *testing.T) {
	needAPIServer(t)
	r := &ModelDeploymentReconciler{Client: k8s, Profile: testProfile(t)}
	key := client.ObjectKey{Namespace: newNamespace(t), Name: "gone"}

	_, err := r.Reconcile(context.Background(), ctrl.Request{NamespacedName: key})
	if err != nil {
		t.Errorf("Reconcile = %v, want nil: a deleted ModelDeployment needs nothing", err)
	}
	var dep appsv1.Deployment
	if err := k8s.Get(context.Background(), key, &dep); !apierrors.IsNotFound(err) {
		t.Errorf("get deployment = %v, want not found", err)
	}
}

// The manager only retries when Reconcile returns the error. A dropped error
// leaves the ModelDeployment wrong until something else happens to it.
func TestReconcileReturnsErrors(t *testing.T) {
	errAPI := errors.New("API server said no")
	failApply := func(kind string) interceptor.Funcs {
		return interceptor.Funcs{
			Apply: func(ctx context.Context, c client.WithWatch, obj runtime.ApplyConfiguration, opts ...client.ApplyOption) error {
				if o, ok := obj.(interface{ GetKind() string }); ok && o.GetKind() == kind {
					return errAPI
				}
				return c.Apply(ctx, obj, opts...)
			},
		}
	}
	tests := []struct {
		name  string
		funcs interceptor.Funcs
	}{
		{"apply deployment", failApply("Deployment")},
		{"apply service", failApply("Service")},
		{"list pods", interceptor.Funcs{
			List: func(context.Context, client.WithWatch, client.ObjectList, ...client.ListOption) error {
				return errAPI
			},
		}},
		{"update status", interceptor.Funcs{
			SubResourceUpdate: func(context.Context, client.Client, string, client.Object, ...client.SubResourceUpdateOption) error {
				return errAPI
			},
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newFixture(t)
			f.r.Client = interceptor.NewClient(k8s, tt.funcs)
			if _, err := f.r.Reconcile(f.ctx, ctrl.Request{NamespacedName: f.key}); !errors.Is(err, errAPI) {
				t.Errorf("Reconcile = %v, want the API server's error", err)
			}
		})
	}
}
