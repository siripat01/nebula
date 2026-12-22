package controller

import (
	"reflect"
	"slices"
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/util/intstr"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

func testModelDeployment(minReplicas int32) *nebulav1alpha1.ModelDeployment {
	return &nebulav1alpha1.ModelDeployment{
		ObjectMeta: metav1.ObjectMeta{Name: "chat", Namespace: "team-a", UID: "uid-1"},
		Spec: nebulav1alpha1.ModelDeploymentSpec{
			Model:    "qwen-0.5b",
			Runtime:  "vllm",
			Tier:     "interactive",
			Pool:     "kind-local/default",
			Replicas: nebulav1alpha1.ReplicaRange{Min: minReplicas, Max: 3},
		},
	}
}

func testProfile(t *testing.T) Profile {
	t.Helper()
	p, err := NewProfile("fake", "kind.local/fake-llm:abc")
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// checkMeta checks what the Deployment and the Service share: name, namespace,
// labels and the owner reference that lets Kubernetes delete them with md.
func checkMeta(t *testing.T, kind string, got metav1.ObjectMeta) {
	t.Helper()
	if got.Name != "chat" || got.Namespace != "team-a" {
		t.Errorf("%s is %s/%s, want team-a/chat", kind, got.Namespace, got.Name)
	}
	if got.Labels[deploymentLabel] != "chat" {
		t.Errorf("%s label %s = %q, want chat", kind, deploymentLabel, got.Labels[deploymentLabel])
	}
	if got.Labels[managedByLabel] != fieldOwner {
		t.Errorf("%s label %s = %q, want %s", kind, managedByLabel, got.Labels[managedByLabel], fieldOwner)
	}
	if len(got.OwnerReferences) != 1 {
		t.Fatalf("%s has %d owner references, want 1", kind, len(got.OwnerReferences))
	}
	ref := got.OwnerReferences[0]
	if ref.APIVersion != "nebula.dev/v1alpha1" || ref.Kind != "ModelDeployment" || ref.Name != "chat" || ref.UID != "uid-1" {
		t.Errorf("%s owner = %+v, want the ModelDeployment team-a/chat", kind, ref)
	}
	if ref.Controller == nil || !*ref.Controller {
		t.Errorf("%s owner is not marked controller: Owns() watches only controller references", kind)
	}
}

func TestRenderDeployment(t *testing.T) {
	dep, _ := render(testModelDeployment(1), testProfile(t))

	if dep.APIVersion != "apps/v1" || dep.Kind != "Deployment" {
		t.Errorf("type = %s %s, want apps/v1 Deployment: server-side apply needs both", dep.APIVersion, dep.Kind)
	}
	checkMeta(t, "Deployment", dep.ObjectMeta)

	if dep.Spec.Selector == nil || !reflect.DeepEqual(dep.Spec.Selector.MatchLabels, map[string]string{deploymentLabel: "chat"}) {
		t.Errorf("selector = %v, want only %s=chat", dep.Spec.Selector, deploymentLabel)
	}
	if dep.Spec.Template.Labels[deploymentLabel] != "chat" {
		t.Errorf("pod labels = %v: the selector must match them", dep.Spec.Template.Labels)
	}
	if got := dep.Spec.Template.Labels["nebula.dev/role"]; got != "model-server" {
		t.Errorf("pod label nebula.dev/role = %q, want model-server: the NetworkPolicy selects it", got)
	}

	pod := dep.Spec.Template.Spec
	if pod.SecurityContext == nil || pod.SecurityContext.RunAsNonRoot == nil || !*pod.SecurityContext.RunAsNonRoot {
		t.Error("pod may run as root")
	}
	if len(pod.Containers) != 1 {
		t.Fatalf("pod has %d containers, want 1", len(pod.Containers))
	}
	c := pod.Containers[0]
	if c.Image != "kind.local/fake-llm:abc" {
		t.Errorf("image = %q", c.Image)
	}
	wantArgs := []string{"--addr=:8000", "--ttft=300ms", "--tokens-per-second=20", "--model=qwen-0.5b"}
	if !slices.Equal(c.Args, wantArgs) {
		t.Errorf("args = %q, want %q", c.Args, wantArgs)
	}
	if len(c.Ports) != 1 || c.Ports[0].Name != portName || c.Ports[0].ContainerPort != 8000 {
		t.Errorf("ports = %+v, want one named %s on 8000", c.Ports, portName)
	}
	if c.ReadinessProbe == nil || c.ReadinessProbe.HTTPGet == nil {
		t.Fatal("no HTTP readiness probe")
	}
	if got := c.ReadinessProbe.HTTPGet; got.Path != "/health" || got.Port != intstr.FromString(portName) {
		t.Errorf("readiness probe = %s on %v, want /health on %s", got.Path, got.Port.String(), portName)
	}
	if !reflect.DeepEqual(c.Resources, testProfile(t).Resources) {
		t.Errorf("resources = %v, want the profile's", c.Resources)
	}
	if c.SecurityContext == nil || c.SecurityContext.AllowPrivilegeEscalation == nil || *c.SecurityContext.AllowPrivilegeEscalation {
		t.Error("container may escalate privileges")
	}
}

func TestRenderReplicas(t *testing.T) {
	tests := []struct {
		min, want int32
	}{
		{0, 1}, // scale to zero needs KEDA (M2); until then keep one pod
		{1, 1},
		{3, 3},
	}
	for _, tt := range tests {
		dep, _ := render(testModelDeployment(tt.min), testProfile(t))
		if dep.Spec.Replicas == nil {
			t.Fatalf("replicas.min %d: replicas not set", tt.min)
		}
		if got := *dep.Spec.Replicas; got != tt.want {
			t.Errorf("replicas.min %d: replicas = %d, want %d", tt.min, got, tt.want)
		}
	}
}

func TestRenderService(t *testing.T) {
	dep, svc := render(testModelDeployment(1), testProfile(t))

	if svc.APIVersion != "v1" || svc.Kind != "Service" {
		t.Errorf("type = %s %s, want v1 Service", svc.APIVersion, svc.Kind)
	}
	checkMeta(t, "Service", svc.ObjectMeta)
	if !reflect.DeepEqual(svc.Spec.Selector, dep.Spec.Selector.MatchLabels) {
		t.Errorf("service selector = %v, want the Deployment's %v", svc.Spec.Selector, dep.Spec.Selector.MatchLabels)
	}
	want := []corev1.ServicePort{{Name: portName, Port: 80, TargetPort: intstr.FromString(portName)}}
	if !reflect.DeepEqual(svc.Spec.Ports, want) {
		t.Errorf("ports = %+v, want %+v", svc.Spec.Ports, want)
	}
}

// A Profile is shared by every deployment. If render appends --model= into the
// profile's own array, one deployment's model leaks into the next.
func TestRenderLeavesTheProfileAlone(t *testing.T) {
	p := testProfile(t)
	p.Args = append(make([]string, 0, 10), p.Args...) // room to append in place
	before := slices.Clone(p.Args)

	first, _ := render(testModelDeployment(1), p)
	other := testModelDeployment(1)
	other.Spec.Model = "llama-1b"
	render(other, p)

	if !slices.Equal(p.Args, before) {
		t.Errorf("profile args changed to %q", p.Args)
	}
	if got := first.Spec.Template.Spec.Containers[0].Args; !slices.Contains(got, "--model=qwen-0.5b") {
		t.Errorf("first deployment's args became %q", got)
	}
}

// render is pure: the same input gives the same output, so a second reconcile
// applies nothing new.
func TestRenderIsPure(t *testing.T) {
	d1, s1 := render(testModelDeployment(1), testProfile(t))
	d2, s2 := render(testModelDeployment(1), testProfile(t))
	if !reflect.DeepEqual(d1, d2) || !reflect.DeepEqual(s1, s2) {
		t.Error("two renders of the same input differ")
	}
}
