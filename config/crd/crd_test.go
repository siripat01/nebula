// Package crd_test checks that the generated CustomResourceDefinitions in
// bases/ make the Kubernetes API server accept and reject the same specs as
// api/openapi.yaml.
package crd_test

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/client-go/rest"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/envtest"
)

const (
	apiVersion = "nebula.dev/v1alpha1"
	namespace  = "crd-test"
)

var k8s client.Client

// TestMain starts a real kube-apiserver and etcd (envtest), installs the CRDs
// from bases/, runs the tests and stops them again.
func TestMain(m *testing.M) {
	if os.Getenv("KUBEBUILDER_ASSETS") == "" {
		fmt.Fprintln(os.Stderr, "KUBEBUILDER_ASSETS is not set: run the tests with `make test`, which downloads kube-apiserver and etcd")
		os.Exit(1)
	}

	env := &envtest.Environment{
		CRDDirectoryPaths:     []string{filepath.Join(".", "bases")},
		ErrorIfCRDPathMissing: true,
	}
	cfg, err := env.Start()
	if err != nil {
		fmt.Fprintln(os.Stderr, "start envtest:", err)
		os.Exit(1)
	}

	code := 1
	if err := setup(cfg); err != nil {
		fmt.Fprintln(os.Stderr, "setup:", err)
	} else {
		code = m.Run()
	}

	if err := env.Stop(); err != nil {
		fmt.Fprintln(os.Stderr, "stop envtest:", err)
	}
	os.Exit(code)
}

func setup(cfg *rest.Config) error {
	var err error
	k8s, err = client.New(cfg, client.Options{})
	if err != nil {
		return err
	}
	ns := &corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: namespace}}
	return k8s.Create(context.Background(), ns)
}

// goodDeployment is a spec the contract accepts. Each case changes one field.
func goodDeployment() map[string]any {
	return map[string]any{
		"model":    "models/qwen3-8b-support",
		"runtime":  "vllm",
		"tier":     "interactive",
		"pool":     "l4-ondemand",
		"replicas": map[string]any{"min": int64(1), "max": int64(4)},
		"slo":      map[string]any{"ttftP95Ms": int64(800)},
	}
}

func goodCluster() map[string]any {
	return map[string]any{
		"cloud":   "local",
		"region":  "kind",
		"role":    "spoke",
		"gpuType": "none",
	}
}

func pool(name, capacity, usdPerHour string) map[string]any {
	return map[string]any{"name": name, "capacity": capacity, "usdPerHour": usdPerHour}
}

func TestModelDeploymentValidation(t *testing.T) {
	tests := []struct {
		name   string
		edit   func(spec map[string]any)
		accept bool
	}{
		{name: "good spec", edit: func(map[string]any) {}, accept: true},
		{name: "batch tier scaled to zero", edit: func(s map[string]any) {
			s["tier"] = "batch"
			s["replicas"] = map[string]any{"min": int64(0), "max": int64(1)}
		}, accept: true},
		{name: "unknown tier", edit: func(s map[string]any) { s["tier"] = "bogus" }},
		{name: "unknown runtime", edit: func(s map[string]any) { s["runtime"] = "tgi" }},
		{name: "max replicas 0", edit: func(s map[string]any) {
			s["replicas"] = map[string]any{"min": int64(0), "max": int64(0)}
		}},
		{name: "negative min replicas", edit: func(s map[string]any) {
			s["replicas"] = map[string]any{"min": int64(-1), "max": int64(2)}
		}},
		{name: "min above max", edit: func(s map[string]any) {
			s["replicas"] = map[string]any{"min": int64(3), "max": int64(2)}
		}},
		{name: "ttft target 0", edit: func(s map[string]any) {
			s["slo"] = map[string]any{"ttftP95Ms": int64(0)}
		}},
		{name: "missing model", edit: func(s map[string]any) { delete(s, "model") }},
		{name: "empty model", edit: func(s map[string]any) { s["model"] = "" }},
		{name: "missing pool", edit: func(s map[string]any) { delete(s, "pool") }},
	}
	for i, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			spec := goodDeployment()
			tt.edit(spec)
			obj := object("ModelDeployment", fmt.Sprintf("md-%d", i), namespace, spec)
			expect(t, k8s.Create(context.Background(), obj), tt.accept)
		})
	}
}

func TestClusterValidation(t *testing.T) {
	tests := []struct {
		name   string
		edit   func(spec map[string]any)
		accept bool
	}{
		{name: "good spec", edit: func(map[string]any) {}, accept: true},
		{name: "unknown cloud", edit: func(s map[string]any) { s["cloud"] = "azure" }},
		{name: "unknown role", edit: func(s map[string]any) { s["role"] = "leader" }},
		{name: "missing region", edit: func(s map[string]any) { delete(s, "region") }},
		{name: "a priced pool", edit: func(s map[string]any) {
			s["pools"] = []any{pool("l4-spot", "spot", "0.28")}
		}, accept: true},
		{name: "pool with unknown capacity", edit: func(s map[string]any) {
			s["pools"] = []any{pool("l4-spot", "reserved", "0.28")}
		}},
		{name: "pool price is not a number", edit: func(s map[string]any) {
			s["pools"] = []any{pool("l4-spot", "spot", "cheap")}
		}},
		{name: "pool price is negative", edit: func(s map[string]any) {
			s["pools"] = []any{pool("l4-spot", "spot", "-1")}
		}},
		{name: "the same pool twice", edit: func(s map[string]any) {
			s["pools"] = []any{pool("l4-spot", "spot", "0.28"), pool("l4-spot", "spot", "0.30")}
		}},
	}
	for i, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			spec := goodCluster()
			tt.edit(spec)
			obj := object("Cluster", fmt.Sprintf("cluster-%d", i), "", spec)
			expect(t, k8s.Create(context.Background(), obj), tt.accept)
		})
	}
}

// TestStatusIsASubresource checks that a normal update cannot change status:
// only the controller, through the status subresource, may write it.
func TestStatusIsASubresource(t *testing.T) {
	ctx := context.Background()
	obj := object("ModelDeployment", "status-check", namespace, goodDeployment())
	if err := k8s.Create(ctx, obj); err != nil {
		t.Fatalf("create: %v", err)
	}

	if err := unstructured.SetNestedField(obj.Object, "Ready", "status", "phase"); err != nil {
		t.Fatal(err)
	}
	if err := k8s.Update(ctx, obj); err != nil {
		t.Fatalf("update: %v", err)
	}

	got := object("ModelDeployment", "", "", nil)
	if err := k8s.Get(ctx, client.ObjectKey{Namespace: namespace, Name: "status-check"}, got); err != nil {
		t.Fatalf("get: %v", err)
	}
	if phase, _, _ := unstructured.NestedString(got.Object, "status", "phase"); phase != "" {
		t.Errorf("status.phase = %q after a spec update; want it unchanged (status must be a subresource)", phase)
	}
}

func object(kind, name, ns string, spec map[string]any) *unstructured.Unstructured {
	obj := &unstructured.Unstructured{Object: map[string]any{}}
	obj.SetAPIVersion(apiVersion)
	obj.SetKind(kind)
	obj.SetName(name)
	obj.SetNamespace(ns)
	if spec != nil {
		obj.Object["spec"] = spec
	}
	return obj
}

func expect(t *testing.T, err error, accept bool) {
	t.Helper()
	switch {
	case accept && err != nil:
		t.Errorf("rejected a valid spec: %v", err)
	case !accept && err == nil:
		t.Error("accepted an invalid spec")
	case !accept && !apierrors.IsInvalid(err):
		t.Errorf("want a validation error (422), got: %v", err)
	}
}
