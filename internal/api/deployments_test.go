package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// modelDeployment builds a ModelDeployment in the given namespace.
func modelDeployment(namespace, name string) *nebulav1alpha1.ModelDeployment {
	return &nebulav1alpha1.ModelDeployment{
		ObjectMeta: metav1.ObjectMeta{Namespace: namespace, Name: name},
		Spec: nebulav1alpha1.ModelDeploymentSpec{
			Model:    "models/qwen3-8b-support",
			Runtime:  "vllm",
			Tier:     "interactive",
			Pool:     "l4-ondemand",
			Replicas: nebulav1alpha1.ReplicaRange{Min: 1, Max: 4},
			SLO:      nebulav1alpha1.SLO{TTFTP95Ms: 800},
		},
	}
}

// deploymentFixture is clusterFixture plus a cluster and deployments in two
// projects, and one hidden in kube-system.
func deploymentFixture() []client.Object {
	ready := modelDeployment("support-assistant", "support-bot")
	ready.Status = nebulav1alpha1.ModelDeploymentStatus{
		Phase: "Ready", Message: "1 of 1 replicas ready", ReadyReplicas: 1,
		Cluster: "gke-spoke", Endpoint: "http://support-bot.support-assistant.svc:8000/v1",
	}

	return append(clusterFixture(),
		clusterAt("gke-spoke", "gcp", "spoke", testNow),
		ready,
		modelDeployment("support-assistant", "faq-bot"),
		modelDeployment("support-assistant", "triage"),
		modelDeployment("research-sandbox", "experiment"),
		modelDeployment("kube-system", "sneaky"),
	)
}

func decodeDeployments(t *testing.T, rec *httptest.ResponseRecorder) DeploymentList {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var list DeploymentList
	if err := json.NewDecoder(rec.Body).Decode(&list); err != nil {
		t.Fatalf("body is not a DeploymentList: %v", err)
	}
	return list
}

func deploymentNames(list DeploymentList) []string {
	var out []string
	for _, d := range list.Items {
		out = append(out, d.Name)
	}
	return out
}

// wantNotFound checks rec is the mock's not-found problem.
func wantNotFound(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404; body: %s", rec.Code, rec.Body)
	}
	p := decodeProblem(t, rec)
	if p.Type != problemTypeBase+"not-found" || p.Title != "Not found" {
		t.Errorf("type, title = %q, %q; want the mock's not-found problem", p.Type, p.Title)
	}
}

// --- ListDeployments ---

func TestListDeploymentsOnlyThisProject(t *testing.T) {
	s := newTestServer(t, deploymentFixture()...)

	got := deploymentNames(decodeDeployments(t, get(t, s, "/api/v1/projects/support-assistant/deployments")))
	if want := []string{"faq-bot", "support-bot", "triage"}; !slices.Equal(got, want) {
		t.Errorf("names = %v, want %v (sorted, and nothing from other projects)", got, want)
	}
}

func TestListDeploymentsMapsSpecAndStatus(t *testing.T) {
	s := newTestServer(t, deploymentFixture()...)

	list := decodeDeployments(t, get(t, s, "/api/v1/projects/support-assistant/deployments"))
	i := slices.IndexFunc(list.Items, func(d Deployment) bool { return d.Name == "support-bot" })
	if i < 0 {
		t.Fatal("support-bot missing")
	}
	d := list.Items[i]

	if d.Model != "models/qwen3-8b-support" || d.Runtime != Vllm || d.Tier != Interactive || d.Pool != "l4-ondemand" {
		t.Errorf("spec = %q %q %q %q", d.Model, d.Runtime, d.Tier, d.Pool)
	}
	if d.Replicas != (Replicas{Min: 1, Max: 4, Ready: 1}) {
		t.Errorf("replicas = %+v, want {Min:1 Max:4 Ready:1}", d.Replicas)
	}
	if d.Slo.TtftP95Ms != 800 {
		t.Errorf("slo.ttftP95Ms = %v, want 800", d.Slo.TtftP95Ms)
	}
	if d.Status.Phase != DeploymentPhaseReady || d.Status.Message != "1 of 1 replicas ready" {
		t.Errorf("status = %+v", d.Status)
	}
	if d.Cluster != "gke-spoke" || d.Cloud != Gcp {
		t.Errorf("cluster, cloud = %q, %q; want gke-spoke, gcp (from the Cluster resource)", d.Cluster, d.Cloud)
	}
}

// The controller has not written status yet: the deployment is Pending.
func TestListDeploymentsNoStatusIsPending(t *testing.T) {
	s := newTestServer(t, deploymentFixture()...)

	list := decodeDeployments(t, get(t, s, "/api/v1/projects/support-assistant/deployments"))
	for _, d := range list.Items {
		if d.Name == "faq-bot" && d.Status.Phase != DeploymentPhasePending {
			t.Errorf("faq-bot phase = %q, want Pending", d.Status.Phase)
		}
	}
}

func TestListDeploymentsPages(t *testing.T) {
	s := newTestServer(t, deploymentFixture()...)
	base := "/api/v1/projects/support-assistant/deployments?limit=2"

	first := decodeDeployments(t, get(t, s, base))
	if got, want := deploymentNames(first), []string{"faq-bot", "support-bot"}; !slices.Equal(got, want) {
		t.Fatalf("page 1 = %v, want %v", got, want)
	}
	if first.NextCursor == nil {
		t.Fatal("page 1 nextCursor = nil, want a cursor")
	}
	second := decodeDeployments(t, get(t, s, base+"&cursor="+*first.NextCursor))
	if got, want := deploymentNames(second), []string{"triage"}; !slices.Equal(got, want) {
		t.Errorf("page 2 = %v, want %v", got, want)
	}
}

func TestListDeploymentsEmptyProject(t *testing.T) {
	rec := get(t, newTestServer(t, deploymentFixture()...), "/api/v1/projects/zeta/deployments")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Errorf("body = %s, want items to be []", rec.Body)
	}
}

// Tenancy: a path must never reach a namespace that is not a project.
func TestListDeploymentsNotAProject(t *testing.T) {
	for _, project := range []string{"no-such-project", "kube-system", "nebula-system"} {
		t.Run(project, func(t *testing.T) {
			wantNotFound(t, get(t, newTestServer(t, deploymentFixture()...), "/api/v1/projects/"+project+"/deployments"))
		})
	}
}

func TestListDeploymentsBadCursor(t *testing.T) {
	rec := get(t, newTestServer(t, deploymentFixture()...), "/api/v1/projects/support-assistant/deployments?cursor=!!!")
	if rec.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400; body: %s", rec.Code, rec.Body)
	}
}

// --- GetDeployment ---

func TestGetDeployment(t *testing.T) {
	rec := get(t, newTestServer(t, deploymentFixture()...), "/api/v1/projects/support-assistant/deployments/support-bot")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var d Deployment
	if err := json.NewDecoder(rec.Body).Decode(&d); err != nil {
		t.Fatal(err)
	}
	if d.Name != "support-bot" || d.Status.Phase != DeploymentPhaseReady || d.Cloud != Gcp {
		t.Errorf("got %q phase %q cloud %q; want support-bot Ready gcp", d.Name, d.Status.Phase, d.Cloud)
	}
}

func TestGetDeploymentNotFound(t *testing.T) {
	tests := []struct{ name, target string }{
		{"no such deployment", "/api/v1/projects/support-assistant/deployments/nope"},
		{"deployment in another project", "/api/v1/projects/support-assistant/deployments/experiment"},
		{"no such project", "/api/v1/projects/no-such-project/deployments/support-bot"},
		{"not a project", "/api/v1/projects/kube-system/deployments/sneaky"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			wantNotFound(t, get(t, newTestServer(t, deploymentFixture()...), tt.target))
		})
	}
}

func TestGetDeploymentReaderFails(t *testing.T) {
	c := fake.NewClientBuilder().
		WithScheme(NewScheme()).
		WithObjects(deploymentFixture()...).
		WithInterceptorFuncs(interceptor.Funcs{
			Get: func(context.Context, client.WithWatch, client.ObjectKey, client.Object, ...client.GetOption) error {
				return errors.New("cache not synced")
			},
		}).
		Build()

	rec := get(t, NewServer(c, c, c), "/api/v1/projects/support-assistant/deployments/support-bot")
	if rec.Code != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want 503; body: %s", rec.Code, rec.Body)
	}
}

// readerWith returns a fake client that holds objs, and a counter of how many
// ModelDeployments were read from it one at a time. A non-nil fail is returned
// by those reads.
func readerWith(fail error, objs ...client.Object) (client.WithWatch, *int) {
	reads := new(int)
	c := fake.NewClientBuilder().
		WithScheme(NewScheme()).
		WithObjects(objs...).
		WithInterceptorFuncs(interceptor.Funcs{
			Get: func(ctx context.Context, c client.WithWatch, key client.ObjectKey, obj client.Object, opts ...client.GetOption) error {
				if _, ok := obj.(*nebulav1alpha1.ModelDeployment); ok {
					*reads++
					if fail != nil {
						return fail
					}
				}
				return c.Get(ctx, key, obj, opts...)
			},
		}).
		Build()
	return c, reads
}

// A create goes straight to Kubernetes and the cache hears about it a moment
// later. A GET in between must still find the deployment.
func TestGetDeploymentReadsYourWrites(t *testing.T) {
	cached, _ := readerWith(nil, createFixture()...)
	direct, _ := readerWith(nil, createFixture()...)
	s := NewServer(cached, direct, direct) // the cache never hears about writes
	decodeCreated(t, post(t, s, createPath, validSpec()))

	rec := get(t, s, createPath+"/new-bot")
	if rec.Code != http.StatusOK {
		t.Errorf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
}

func TestGetDeploymentDirectRead(t *testing.T) {
	broken := errors.New("connection refused")
	tests := []struct {
		name      string
		target    string
		cacheErr  error
		directErr error
		status    int
		reads     int // direct reads
	}{
		{"in the cache", "/support-bot", nil, nil, http.StatusOK, 0},
		{"in neither", "/nope", nil, nil, http.StatusNotFound, 1},
		{"not in the cache, direct read fails", "/nope", nil, broken, http.StatusServiceUnavailable, 1},
		{"cache fails", "/support-bot", broken, nil, http.StatusServiceUnavailable, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cached, _ := readerWith(tt.cacheErr, deploymentFixture()...)
			direct, reads := readerWith(tt.directErr, deploymentFixture()...)

			rec := get(t, NewServer(cached, direct, direct), createPath+tt.target)
			if rec.Code != tt.status {
				t.Errorf("status = %d, want %d; body: %s", rec.Code, tt.status, rec.Body)
			}
			if *reads != tt.reads {
				t.Errorf("direct reads = %d, want %d", *reads, tt.reads)
			}
		})
	}
}
