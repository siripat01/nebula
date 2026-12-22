package controller

import (
	"context"
	"errors"
	"testing"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// heartbeat is a ClusterReconciler for a Cluster of the test's own, with a
// clock the test moves by hand.
type heartbeat struct {
	t    *testing.T
	r    *ClusterReconciler
	name string
	now  time.Time
}

func newHeartbeat(t *testing.T) *heartbeat {
	t.Helper()
	needAPIServer(t)
	c := &nebulav1alpha1.Cluster{
		ObjectMeta: metav1.ObjectMeta{GenerateName: "test-"},
		Spec:       nebulav1alpha1.ClusterSpec{Cloud: "local", Region: "kind", Role: "spoke", GpuType: "none"},
	}
	if err := k8s.Create(context.Background(), c); err != nil {
		t.Fatal(err)
	}
	h := &heartbeat{t: t, name: c.Name, now: time.Date(2026, 12, 22, 9, 0, 0, 0, time.UTC)}
	h.r = &ClusterReconciler{Client: k8s, Name: c.Name, Now: func() time.Time { return h.now }}
	return h
}

func (h *heartbeat) request() ctrl.Request {
	return ctrl.Request{NamespacedName: types.NamespacedName{Name: h.name}}
}

// reconcile checks when Reconcile asks to be called again.
func (h *heartbeat) reconcile(wantAgain time.Duration) {
	h.t.Helper()
	res, err := h.r.Reconcile(context.Background(), h.request())
	if err != nil {
		h.t.Fatalf("Reconcile: %v", err)
	}
	if res.RequeueAfter != wantAgain {
		h.t.Errorf("RequeueAfter = %v, want %v", res.RequeueAfter, wantAgain)
	}
}

func (h *heartbeat) wantLastSeen(want time.Time) {
	h.t.Helper()
	var c nebulav1alpha1.Cluster
	if err := k8s.Get(context.Background(), h.request().NamespacedName, &c); err != nil {
		h.t.Fatal(err)
	}
	if c.Status.LastSeen == nil {
		h.t.Fatalf("lastSeen is not set, want %v", want)
	}
	if !c.Status.LastSeen.Time.Equal(want) {
		h.t.Errorf("lastSeen = %v, want %v", c.Status.LastSeen.UTC(), want)
	}
}

func TestHeartbeatAdvances(t *testing.T) {
	h := newHeartbeat(t)
	h.reconcile(30 * time.Second)
	h.wantLastSeen(h.now)

	h.now = h.now.Add(30 * time.Second)
	h.reconcile(30 * time.Second)
	h.wantLastSeen(h.now)
}

// Our own write is a change to the Cluster, so it calls Reconcile again at
// once. If that wrote too, the heartbeat would never rest.
func TestHeartbeatWaitsUntilDue(t *testing.T) {
	h := newHeartbeat(t)
	first := h.now
	h.reconcile(30 * time.Second)

	h.now = first.Add(10 * time.Second)
	h.reconcile(20 * time.Second) // 10 s have passed: 20 s to go
	h.wantLastSeen(first)
}

func TestHeartbeatIgnoresOtherClusters(t *testing.T) {
	h := newHeartbeat(t)
	h.r.Name = "some-other-cluster"
	h.reconcile(0)

	var c nebulav1alpha1.Cluster
	if err := k8s.Get(context.Background(), h.request().NamespacedName, &c); err != nil {
		t.Fatal(err)
	}
	if c.Status.LastSeen != nil {
		t.Errorf("lastSeen = %v on a cluster this controller does not run in", c.Status.LastSeen)
	}
}

func TestHeartbeatStopsWhenTheClusterIsGone(t *testing.T) {
	h := newHeartbeat(t)
	h.name = "gone"
	h.r.Name = "gone"
	h.reconcile(0)
}

func TestHeartbeatReturnsErrors(t *testing.T) {
	h := newHeartbeat(t)
	errAPI := errors.New("API server said no")
	h.r.Client = interceptor.NewClient(k8s, interceptor.Funcs{
		SubResourceUpdate: func(context.Context, client.Client, string, client.Object, ...client.SubResourceUpdateOption) error {
			return errAPI
		},
	})
	if _, err := h.r.Reconcile(context.Background(), h.request()); !errors.Is(err, errAPI) {
		t.Errorf("Reconcile = %v, want the API server's error", err)
	}
}
