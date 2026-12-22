package v1alpha1

import metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

// ClusterSpec defines the desired state of a cluster.
type ClusterSpec struct {
	// +kubebuilder:validation:MinLength=1
	// +kubebuilder:validation:Enum=gcp;aws;local
	Cloud string `json:"cloud"`
	// +kubebuilder:validation:MinLength=1
	Region string `json:"region"`
	// +kubebuilder:validation:Enum=hub;spoke
	Role string `json:"role"`
	// +kubebuilder:validation:MinLength=1
	GpuType string `json:"gpuType"`
	// Pools are the GPU pools this cluster offers, with their prices.
	// +optional
	// +listType=map
	// +listMapKey=name
	Pools []PoolOffer `json:"pools,omitempty"`
}

// PoolOffer is one GPU pool a cluster offers and what one replica on it costs.
type PoolOffer struct {
	// +kubebuilder:validation:MinLength=1
	Name string `json:"name"`
	// +kubebuilder:validation:Enum=spot;on-demand
	Capacity string `json:"capacity"`
	// UsdPerHour is the price of one replica for one hour, as a decimal string
	// such as "0.71". Kubernetes API conventions avoid floats in resources.
	// +kubebuilder:validation:Pattern=`^[0-9]+(\.[0-9]+)?$`
	UsdPerHour string `json:"usdPerHour"`
}

// GPUCount is how many GPUs a cluster has and how many are in use.
type GPUCount struct {
	// +kubebuilder:validation:Minimum=0
	Total int32 `json:"total"`
	// +kubebuilder:validation:Minimum=0
	Busy int32 `json:"busy"`
}

// Queue is the work waiting for a GPU on a cluster.
type Queue struct {
	// +kubebuilder:validation:Minimum=0
	Waiting int32 `json:"waiting"`
	// Reason says why work is waiting, for example "no spot capacity".
	// +optional
	Reason string `json:"reason,omitempty"`
}

// ClusterStatus is what the cluster reconciler observed. Only the controller writes it.
type ClusterStatus struct {
	// +optional
	GPUs *GPUCount `json:"gpus,omitempty"`
	// +optional
	Queue *Queue `json:"queue,omitempty"`
	// LastSeen is the last heartbeat. The hub marks a spoke unreachable when it is old.
	// +optional
	LastSeen *metav1.Time `json:"lastSeen,omitempty"`
}

// Cluster is the Schema for the clusters API
// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:resource:scope=Cluster
// +kubebuilder:printcolumn:name="Cloud",type=string,JSONPath=`.spec.cloud`
// +kubebuilder:printcolumn:name="Role",type=string,JSONPath=`.spec.role`
// +kubebuilder:printcolumn:name="Last seen",type=date,JSONPath=`.status.lastSeen`
type Cluster struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   ClusterSpec   `json:"spec"`
	Status ClusterStatus `json:"status,omitempty"`
}

// ClusterList contains a list of Cluster
// +kubebuilder:object:root=true
type ClusterList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []Cluster `json:"items"`
}
