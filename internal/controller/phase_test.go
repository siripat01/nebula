package controller

import (
	"strings"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/utils/ptr"
)

// testDeployment is a Deployment that wants `desired` pods, has `ready` of
// them ready, and whose status is up to date with its spec.
func testDeployment(desired, ready int32) *appsv1.Deployment {
	return &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{Name: "chat", Namespace: "team-a", Generation: 2},
		Spec:       appsv1.DeploymentSpec{Replicas: ptr.To(desired)},
		Status: appsv1.DeploymentStatus{
			ObservedGeneration: 2,
			Replicas:           desired,
			UpdatedReplicas:    desired,
			ReadyReplicas:      ready,
		},
	}
}

// waitingPod is a pod whose model-server container waits for reason.
func waitingPod(name, reason string) corev1.Pod {
	return corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{Name: name},
		Status: corev1.PodStatus{
			ContainerStatuses: []corev1.ContainerStatus{{
				Name:  "model-server",
				State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: reason}},
			}},
		},
	}
}

func TestDerivePhase(t *testing.T) {
	deadline := testDeployment(1, 0)
	deadline.Status.Conditions = []appsv1.DeploymentCondition{{
		Type:    appsv1.DeploymentProgressing,
		Status:  corev1.ConditionFalse,
		Reason:  "ProgressDeadlineExceeded",
		Message: `ReplicaSet "chat-abc" has timed out progressing.`,
	}}

	stillProgressing := testDeployment(1, 0)
	stillProgressing.Status.Conditions = []appsv1.DeploymentCondition{{
		Type:   appsv1.DeploymentProgressing,
		Status: corev1.ConditionTrue,
		Reason: "ReplicaSetUpdated",
	}}

	// The spec changed (generation 3) but the Deployment controller has not
	// looked yet: its ready count is about the old pods.
	stale := testDeployment(2, 2)
	stale.Generation = 3

	// Rolling out: two pods ready, but only one runs the new spec.
	rolling := testDeployment(2, 2)
	rolling.Status.UpdatedReplicas = 1

	tests := []struct {
		name        string
		dep         *appsv1.Deployment
		pods        []corev1.Pod
		wantPhase   string
		wantMessage string // a part of the message
	}{
		{"no pod ready yet", testDeployment(1, 0), nil, phasePending, "0/1"},
		{"all ready", testDeployment(2, 2), nil, phaseReady, "2/2"},
		{"some ready", testDeployment(3, 1), nil, phaseScaling, "1/3"},
		{"still progressing is not failed", stillProgressing, nil, phasePending, "0/1"},
		{"progress deadline", deadline, nil, phaseFailed, "timed out progressing"},
		{"image pull", testDeployment(1, 0), []corev1.Pod{waitingPod("chat-1", "ImagePullBackOff")}, phaseFailed, "chat-1: ImagePullBackOff"},
		{"bad image name", testDeployment(1, 0), []corev1.Pod{waitingPod("chat-1", "ErrImagePull")}, phaseFailed, "chat-1: ErrImagePull"},
		{"crash loop beats ready", testDeployment(2, 1), []corev1.Pod{
			waitingPod("chat-1", "ContainerCreating"),
			waitingPod("chat-2", "CrashLoopBackOff"),
		}, phaseFailed, "chat-2: CrashLoopBackOff"},
		{"creating is not failed", testDeployment(1, 0), []corev1.Pod{waitingPod("chat-1", "ContainerCreating")}, phasePending, "0/1"},
		{"stale status is not ready", stale, nil, phaseScaling, "2/2"},
		{"rolling out is not ready", rolling, nil, phaseScaling, "2/2"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			phase, message := derivePhase(tt.dep, tt.pods)
			if phase != tt.wantPhase {
				t.Errorf("phase = %q, want %q (message %q)", phase, tt.wantPhase, message)
			}
			if !strings.Contains(message, tt.wantMessage) {
				t.Errorf("message = %q, want it to contain %q", message, tt.wantMessage)
			}
		})
	}
}
