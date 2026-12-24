package v1alpha1

import metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

// ReplicaRange bounds how many model server pods run.
// +kubebuilder:validation:XValidation:rule="self.max >= self.min",message="max must be at least min"
type ReplicaRange struct {
	// +kubebuilder:validation:Minimum=0
	Min int32 `json:"min"`
	// +kubebuilder:validation:Minimum=1
	Max int32 `json:"max"`
}

// SLO is the latency target the autoscaler holds.
type SLO struct {
	// +kubebuilder:validation:Minimum=1
	TTFTP95Ms int32 `json:"ttftP95Ms"`
}

// ModelDeploymentSpec is what the caller asks for. It mirrors DeploymentSpec in api/openapi.yaml.
type ModelDeploymentSpec struct {
	// +kubebuilder:validation:MinLength=1
	Model string `json:"model"`
	// +kubebuilder:validation:Enum=vllm
	Runtime string `json:"runtime"`
	// +kubebuilder:validation:Enum=interactive;batch
	Tier string `json:"tier"`
	// +kubebuilder:validation:MinLength=1
	Pool     string       `json:"pool"`
	Replicas ReplicaRange `json:"replicas"`
	SLO      SLO          `json:"slo"`
}

// ModelDeploymentStatus is what the controller observed. Only the controller writes it.
type ModelDeploymentStatus struct {
	// +optional
	ObservedGeneration int64 `json:"observedGeneration,omitempty"`
	// +optional
	// +kubebuilder:validation:Enum=Pending;Scaling;Ready;Failed
	Phase string `json:"phase,omitempty"`
	// +optional
	Message string `json:"message,omitempty"`
	// +optional
	ReadyReplicas int32 `json:"readyReplicas,omitempty"`
	// +optional
	Cluster string `json:"cluster,omitempty"`
	// +optional
	Endpoint string `json:"endpoint,omitempty"`
	// +optional
	// +listType=map
	// +listMapKey=type
	Conditions []metav1.Condition `json:"conditions,omitempty"`
}

// ModelDeployment runs a model server for one project.
// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:printcolumn:name="Model",type=string,JSONPath=`.spec.model`
// +kubebuilder:printcolumn:name="Phase",type=string,JSONPath=`.status.phase`
// +kubebuilder:printcolumn:name="Message",type=string,JSONPath=`.status.message`
// +kubebuilder:printcolumn:name="Age",type=date,JSONPath=`.metadata.creationTimestamp`
type ModelDeployment struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   ModelDeploymentSpec   `json:"spec"`
	Status ModelDeploymentStatus `json:"status,omitempty"`
}

// ModelDeploymentList is a list of ModelDeployments.
// +kubebuilder:object:root=true
type ModelDeploymentList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []ModelDeployment `json:"items"`
}
