package controller

import (
	"fmt"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	"k8s.io/utils/ptr"
)

// The phases a ModelDeployment's status can show. They match the Phase enum
// in modeldeployment_types.go and DeploymentPhase in api/openapi.yaml.
const (
	phasePending = "Pending"
	phaseScaling = "Scaling"
	phaseReady   = "Ready"
	phaseFailed  = "Failed"
)

// derivePhase reads what Kubernetes observed about a ModelDeployment's
// Deployment and its pods, and says how it is doing, with a message for people.
func derivePhase(dep *appsv1.Deployment, pods []corev1.Pod) (phase, message string) {
	if msg, ok := progressDeadlineExceeded(dep); ok {
		return phaseFailed, msg
	}

	if msg, ok := podFailure(pods); ok {
		return phaseFailed, msg
	}

	desired := ptr.Deref(dep.Spec.Replicas, 1)
	ready := dep.Status.ReadyReplicas
	counts := fmt.Sprintf("%d/%d replicas ready", ready, desired)
	rolledOut := dep.Status.ObservedGeneration >= dep.Generation && dep.Status.UpdatedReplicas >= desired

	switch {
	case rolledOut && ready >= desired:
		return phaseReady, counts
	case ready > 0:
		return phaseScaling, counts
	default:
		return phasePending, counts
	}
}

// progressDeadlineExceeded reports whether the Deployment gave up: no progress
// for spec.progressDeadlineSeconds (600 s unless set).
//
// Read this one first: podFailure has the same shape, one loop deeper.
func progressDeadlineExceeded(dep *appsv1.Deployment) (string, bool) {
	for _, c := range dep.Status.Conditions {
		if c.Type == appsv1.DeploymentProgressing && c.Reason == "ProgressDeadlineExceeded" {
			return c.Message, true
		}
	}
	return "", false
}

// podFailure reports the first pod whose container waits for a reason that
// does not fix itself: the image cannot be pulled, or the server keeps crashing.
func podFailure(pods []corev1.Pod) (string, bool) {
	for _, pod := range pods {
		for _, status := range pod.Status.ContainerStatuses {
			if status.State.Waiting != nil {
				switch reason := status.State.Waiting.Reason; reason {
				case "ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff":
					return fmt.Sprintf("pod %s: %s", pod.Name, reason), true
				}
			}
		}
	}
	return "", false
}
