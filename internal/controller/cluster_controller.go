package controller

import (
	"context"
	"fmt"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// heartbeatEvery is how often the controller says its cluster is alive. The
// API calls a cluster disconnected after 60 s, so one late beat is no alarm.
const heartbeatEvery = 30 * time.Second

// ClusterReconciler writes status.lastSeen on the Cluster this controller runs
// in. It stands in for a spoke agent until 0003.
type ClusterReconciler struct {
	Client client.Client
	Name   string           // the Cluster to beat for; others belong to other controllers
	Now    func() time.Time // time.Now, or a test's clock
}

// SetupWithManager watches Clusters. That starts the first heartbeat; after
// it, Reconcile asks to be called again.
func (r *ClusterReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&nebulav1alpha1.Cluster{}).
		Complete(r)
}

// Reconcile writes a heartbeat if the last one is heartbeatEvery old, and
// asks to be called again when the next one is due.
func (r *ClusterReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	// TODO(you) 1: if req.Name is not r.Name, it is another cluster's
	// heartbeat, not ours: return ctrl.Result{}, nil.

	if req.Name != r.Name {
		return ctrl.Result{}, nil
	}

	// TODO(you) 2: get the Cluster into a variable. The same as in the
	// ModelDeployment's Reconcile, not found included.
	var cs nebulav1alpha1.Cluster
	if err := r.Client.Get(ctx, req.NamespacedName, &cs); err != nil {
		return ctrl.Result{}, client.IgnoreNotFound(err)
	}

	// TODO(you) 3: if a beat is not due yet, do not write. Ask to be called
	// when it is.
	//   now := r.Now()
	//   Status.LastSeen is a pointer: nil means "never", so a beat is due.
	//   Else age := now.Sub(<LastSeen>.Time), and when age < heartbeatEvery:
	//     return ctrl.Result{RequeueAfter: <the time left>}, nil
	//
	// Hint (concept): our own write in TODO 4 changes the Cluster, so the
	// watch calls Reconcile again at once. Without this check it would write
	// again, and again.
	now := r.Now()
	if cs.Status.LastSeen != nil {
		age := now.Sub(cs.Status.LastSeen.Time)
		if age < heartbeatEvery {
			return ctrl.Result{RequeueAfter: heartbeatEvery - age}, nil
		}
	}

	// TODO(you) 4: set Status.LastSeen to &metav1.Time{Time: now}, update the
	// status (return the error, wrapped, like last time), then
	// return ctrl.Result{RequeueAfter: heartbeatEvery}, nil.
	cs.Status.LastSeen = &metav1.Time{Time: now}
	if err := r.Client.Status().Update(ctx, &cs); err != nil {
		return ctrl.Result{}, fmt.Errorf("update status: %w", err)
	}

	return ctrl.Result{RequeueAfter: heartbeatEvery}, nil
}
