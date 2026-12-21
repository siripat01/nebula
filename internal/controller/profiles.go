package controller

import (
	"fmt"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/resource"
)

// Profile says how to run a model server: which image, with which arguments,
// on which port, and where Kubernetes asks whether it is ready.
//
// A ModelDeployment names a runtime (vllm), never an image. The controller's
// --profile flag picks one Profile for every deployment, so kind runs fake-llm
// and a GPU cluster runs vLLM from the same controller code.
type Profile struct {
	Name      string
	Image     string
	Args      []string // render adds --model=<spec.model> after these
	Port      int32    // the container port, and the Service's target port
	ReadyPath string   // the HTTP path of the readiness probe
	Resources corev1.ResourceRequirements
}

// NewProfile returns the profile called name, running image. The image comes
// from a flag because ko resolves it at deploy time: the manifest says
// ko://github.com/siripat01/nebula/cmd/fake-llm and the controller gets a digest.
func NewProfile(name, image string) (Profile, error) {
	if image == "" {
		return Profile{}, fmt.Errorf("profile %q: no image", name)
	}
	switch name {
	case "fake":
		return Profile{
			Name:      "fake",
			Image:     image,
			Args:      []string{"--addr=:8000", "--ttft=300ms", "--tokens-per-second=20"},
			Port:      8000,
			ReadyPath: "/health",
			Resources: corev1.ResourceRequirements{
				Requests: corev1.ResourceList{
					corev1.ResourceCPU:    resource.MustParse("10m"),
					corev1.ResourceMemory: resource.MustParse("16Mi"),
				},
				Limits: corev1.ResourceList{
					corev1.ResourceMemory: resource.MustParse("64Mi"),
				},
			},
		}, nil
	default:
		// cpu arrives in Lesson 12, gpu in 0004.
		return Profile{}, fmt.Errorf("unknown profile %q: want fake", name)
	}
}
