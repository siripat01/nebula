package controller

import (
	"context"
	"fmt"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/equality"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// ModelDeploymentReconciler makes each ModelDeployment's Deployment and
// Service match its spec, and reports how they are doing in its status.
type ModelDeploymentReconciler struct {
	Client  client.Client
	Profile Profile
}

// Reconcile is called with the name of a ModelDeployment whenever it, or
// something it owns, may have changed. It does not get told what changed: it
// looks at everything and makes it right, so running it twice is harmless.
func (r *ModelDeploymentReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	// Every step that can fail returns ctrl.Result{}, err. The manager then
	// calls Reconcile again later, with a growing wait. Wrap each error with
	// what failed: fmt.Errorf("apply deployment: %w", err).
	var md nebulav1alpha1.ModelDeployment

	if err := r.Client.Get(ctx, req.NamespacedName, &md); err != nil {
		return ctrl.Result{}, client.IgnoreNotFound(err)
	}

	dep, svc := render(&md, r.Profile)
	if err := r.apply(ctx, dep); err != nil {
		return ctrl.Result{}, fmt.Errorf("apply deployment: %w", err)
	}
	if err := r.apply(ctx, svc); err != nil {
		return ctrl.Result{}, fmt.Errorf("apply service: %w", err)
	}

	var list corev1.PodList
	if err := r.Client.List(ctx, &list, client.InNamespace(md.Namespace), client.MatchingLabels(dep.Spec.Selector.MatchLabels)); err != nil {
		return ctrl.Result{}, fmt.Errorf("list pods: %w", err)
	}

	phase, message := derivePhase(dep, list.Items)
	status := md.Status.DeepCopy()
	status.ObservedGeneration = md.Generation
	status.ReadyReplicas = dep.Status.ReadyReplicas
	status.Endpoint = endpoint(svc)
	status.Phase = phase
	status.Message = message

	if equality.Semantic.DeepEqual(*status, md.Status) {
		return ctrl.Result{}, nil
	}
	md.Status = *status
	if err := r.Client.Status().Update(ctx, &md); err != nil {
		return ctrl.Result{}, fmt.Errorf("update status: %w", err)
	}

	return ctrl.Result{}, nil
}

// endpoint is the in-cluster URL of the model server behind svc.
func endpoint(svc *corev1.Service) string {
	return fmt.Sprintf("http://%s.%s.svc", svc.Name, svc.Namespace)
}

// apply sends obj with server-side apply, as field owner nebula-controller,
// and fills obj with what the API server has afterwards, status included.
//
// Server-side apply sends the whole desired object every time. The API server
// merges it and records which fields we own, so a field someone else set (an
// autoscaler's replicas, say) is left alone unless we set it too, and an
// apply that changes nothing writes nothing.
//
// obj is converted to unstructured first because render builds typed structs.
// Status is dropped: the controller never sets a Deployment's status.
func (r *ModelDeploymentReconciler) apply(ctx context.Context, obj client.Object) error {
	m, err := runtime.DefaultUnstructuredConverter.ToUnstructured(obj)
	if err != nil {
		return err
	}
	delete(m, "status")
	u := &unstructured.Unstructured{Object: m}
	if err := r.Client.Apply(ctx, client.ApplyConfigurationFromUnstructured(u),
		client.FieldOwner(fieldOwner), client.ForceOwnership); err != nil {
		return err
	}
	return runtime.DefaultUnstructuredConverter.FromUnstructured(u.Object, obj)
}
