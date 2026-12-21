// +kubebuilder:rbac:groups="",resources=namespaces,verbs=get;list;watch
// +kubebuilder:rbac:groups=nebula.dev,resources=modeldeployments,verbs=get;list;watch;create
// +kubebuilder:rbac:groups=nebula.dev,resources=clusters,verbs=get;list;watch

package api
