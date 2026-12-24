package controller

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/rest"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/envtest"
)

// k8s talks to the envtest API server. It is nil when KUBEBUILDER_ASSETS is
// not set; tests that need it call needAPIServer.
var k8s client.WithWatch

// restConfig is how to reach that API server, for tests that start a manager.
var restConfig *rest.Config

// TestMain starts a real kube-apiserver and etcd (envtest) with Nebula's CRDs.
// There is no kube-controller-manager: nothing runs pods, fills a
// Deployment's status or garbage-collects. The tests play those parts.
func TestMain(m *testing.M) {
	if os.Getenv("KUBEBUILDER_ASSETS") == "" {
		os.Exit(m.Run()) // pure tests only; see needAPIServer
	}

	env := &envtest.Environment{
		CRDDirectoryPaths:     []string{filepath.Join("..", "..", "config", "crd", "bases")},
		ErrorIfCRDPathMissing: true,
	}
	cfg, err := env.Start()
	if err != nil {
		fmt.Fprintln(os.Stderr, "start envtest:", err)
		os.Exit(1)
	}

	code := 1
	restConfig = cfg
	if k8s, err = client.NewWithWatch(cfg, client.Options{Scheme: NewScheme()}); err != nil {
		fmt.Fprintln(os.Stderr, "client:", err)
	} else {
		code = m.Run()
	}

	if err := env.Stop(); err != nil {
		fmt.Fprintln(os.Stderr, "stop envtest:", err)
	}
	os.Exit(code)
}

func needAPIServer(t *testing.T) {
	t.Helper()
	if k8s == nil {
		t.Skip("needs an API server: run `make test`, which sets KUBEBUILDER_ASSETS")
	}
}

// newNamespace creates a namespace of the test's own, so tests do not see
// each other's objects.
func newNamespace(t *testing.T) string {
	t.Helper()
	ns := &corev1.Namespace{ObjectMeta: metav1.ObjectMeta{GenerateName: "test-"}}
	if err := k8s.Create(context.Background(), ns); err != nil {
		t.Fatal(err)
	}
	return ns.Name
}
