package controller

import (
	"slices"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/util/intstr"
	"k8s.io/utils/ptr"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

const (
	fieldOwner      = "nebula-controller"
	deploymentLabel = "nebula.dev/deployment"
	managedByLabel  = "app.kubernetes.io/managed-by"
	portName        = "http"
	roleLabel       = "nebula.dev/role"
	roleModelServer = "model-server"
)

// render returns the Deployment and Service that run md with profile p.
// It only builds structs: no Kubernetes calls, so a table test covers it.
func render(md *nebulav1alpha1.ModelDeployment, p Profile) (*appsv1.Deployment, *corev1.Service) {
	// The selector picks this deployment's pods. A Deployment's selector can
	// never change, so it holds only the stable name, no other labels.
	selector := map[string]string{deploymentLabel: md.Name}

	dep := &appsv1.Deployment{
		TypeMeta:   metav1.TypeMeta{APIVersion: "apps/v1", Kind: "Deployment"},
		ObjectMeta: objectMeta(md),
		Spec: appsv1.DeploymentSpec{
			Replicas: ptr.To(desiredReplicas(md.Spec.Replicas)),
			Selector: &metav1.LabelSelector{MatchLabels: selector},
			Template: corev1.PodTemplateSpec{
				// The role label is what the NetworkPolicy in deploy/kind selects.
				ObjectMeta: metav1.ObjectMeta{Labels: map[string]string{
					deploymentLabel: md.Name,
					roleLabel:       roleModelServer,
				}},
				Spec: corev1.PodSpec{
					SecurityContext: &corev1.PodSecurityContext{
						RunAsNonRoot:   ptr.To(true),
						SeccompProfile: &corev1.SeccompProfile{Type: corev1.SeccompProfileTypeRuntimeDefault},
					},
					Containers: []corev1.Container{container(md, p)},
				},
			},
		},
	}

	svc := &corev1.Service{
		TypeMeta:   metav1.TypeMeta{APIVersion: "v1", Kind: "Service"},
		ObjectMeta: objectMeta(md),
		Spec: corev1.ServiceSpec{
			Selector: selector,
			Ports: []corev1.ServicePort{{
				Name:       portName,
				Port:       80,
				TargetPort: intstr.FromString(portName),
			}},
		},
	}
	return dep, svc
}

// objectMeta is the metadata the Deployment and the Service share.
func objectMeta(md *nebulav1alpha1.ModelDeployment) metav1.ObjectMeta {
	kind := nebulav1alpha1.GroupVersion.WithKind("ModelDeployment")

	_ = md
	ref := metav1.NewControllerRef(md, kind)

	meta := metav1.ObjectMeta{
		Name:            md.Name,
		Namespace:       md.Namespace,
		OwnerReferences: []metav1.OwnerReference{*ref},
		Labels: map[string]string{
			deploymentLabel: md.Name,
			managedByLabel:  fieldOwner,
		},
	}

	return meta
}

// desiredReplicas is how many pods to run. Scale to zero needs KEDA (M2), so
// until then a deployment always keeps one pod.
func desiredReplicas(r nebulav1alpha1.ReplicaRange) int32 {
	return max(r.Min, 1)
}

// container is the model server: the profile's image and arguments, plus the
// model this deployment serves.
func container(md *nebulav1alpha1.ModelDeployment, p Profile) corev1.Container {
	return corev1.Container{
		Name:            "model-server",
		Image:           p.Image,
		Resources:       p.Resources,
		SecurityContext: containerSecurity(),
		Ports:           []corev1.ContainerPort{{ContainerPort: p.Port, Name: portName}},
		ReadinessProbe: &corev1.Probe{ProbeHandler: corev1.ProbeHandler{
			HTTPGet: &corev1.HTTPGetAction{
				Path: p.ReadyPath,
				Port: intstr.FromString(portName),
			},
		}},

		Args: slices.Concat(p.Args, []string{"--model=" + md.Spec.Model}),
	}
}

// containerSecurity meets the "restricted" Pod Security Standard.
func containerSecurity() *corev1.SecurityContext {
	return &corev1.SecurityContext{
		AllowPrivilegeEscalation: ptr.To(false),
		ReadOnlyRootFilesystem:   ptr.To(true),
		Capabilities:             &corev1.Capabilities{Drop: []corev1.Capability{"ALL"}},
	}
}
