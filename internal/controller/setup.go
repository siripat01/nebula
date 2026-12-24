package controller

import (
	"context"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/labels"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/selection"
	"k8s.io/apimachinery/pkg/types"
	utilruntime "k8s.io/apimachinery/pkg/util/runtime"
	clientgoscheme "k8s.io/client-go/kubernetes/scheme"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/cache"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/handler"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// NewScheme returns a scheme with the built-in Kubernetes types and Nebula's types.
func NewScheme() *runtime.Scheme {
	scheme := runtime.NewScheme()
	utilruntime.Must(clientgoscheme.AddToScheme(scheme))
	utilruntime.Must(nebulav1alpha1.AddToScheme(scheme))
	return scheme
}

// CacheOptions keeps only model server pods in the manager's cache. Without
// it, listing pods would hold every pod in the cluster in memory.
func CacheOptions() cache.Options {
	hasLabel, err := labels.NewRequirement(deploymentLabel, selection.Exists, nil)
	utilruntime.Must(err)
	return cache.Options{
		ByObject: map[client.Object]cache.ByObject{
			&corev1.Pod{}: {Label: labels.NewSelector().Add(*hasLabel)},
		},
	}
}

// SetupWithManager tells mgr which objects to watch, and for each change,
// which ModelDeployment to reconcile.
func (r *ModelDeploymentReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&nebulav1alpha1.ModelDeployment{}).
		Owns(&appsv1.Deployment{}).
		Owns(&corev1.Service{}).
		Watches(&corev1.Pod{}, handler.EnqueueRequestsFromMapFunc(podToModelDeployment)).
		Complete(r)
}

// podToModelDeployment names the ModelDeployment a pod belongs to. Owns cannot
// do this: a pod's owner is a ReplicaSet, whose owner is the Deployment.
func podToModelDeployment(_ context.Context, pod client.Object) []ctrl.Request {
	label := pod.GetLabels()[deploymentLabel]
	if label == "" {
		return nil
	}
	return []ctrl.Request{{
		NamespacedName: types.NamespacedName{
			Name:      label,
			Namespace: pod.GetNamespace(),
		},
	}}
}
