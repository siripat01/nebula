// +kubebuilder:rbac:groups=nebula.dev,resources=modeldeployments,verbs=get;list;watch
// +kubebuilder:rbac:groups=nebula.dev,resources=modeldeployments/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=apps,resources=deployments,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups="",resources=services,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups="",resources=pods,verbs=get;list;watch
// +kubebuilder:rbac:groups=nebula.dev,resources=clusters,verbs=get;list;watch
// +kubebuilder:rbac:groups=nebula.dev,resources=clusters/status,verbs=get;update;patch

// Package controller reconciles Nebula's custom resources into running workloads.
package controller
