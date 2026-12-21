// Package v1alpha1 holds the nebula.dev/v1alpha1 custom resources.
// +kubebuilder:object:generate=true
// +groupName=nebula.dev
package v1alpha1

import (
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/runtime/schema"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

var (
	// GroupVersion is the API group and version of every type in this package.
	GroupVersion = schema.GroupVersion{Group: "nebula.dev", Version: "v1alpha1"}

	// SchemeBuilder collects the functions that register these types with a scheme.
	SchemeBuilder = runtime.NewSchemeBuilder(addKnownTypes)

	// AddToScheme registers these types, so a client can map Go structs to API kinds.
	AddToScheme = SchemeBuilder.AddToScheme
)

func addKnownTypes(s *runtime.Scheme) error {
	s.AddKnownTypes(GroupVersion,
		&Cluster{},
		&ClusterList{},
		&ModelDeployment{},
		&ModelDeploymentList{},
	)

	metav1.AddToGroupVersion(s, GroupVersion)
	return nil
}
