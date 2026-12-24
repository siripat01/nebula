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

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"
)

// namespace builds a Namespace. A non-empty budget becomes the budget annotation;
// project adds the project label.
func namespace(name string, project bool, budget string) *corev1.Namespace {
	ns := &corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: name}}
	if project {
		ns.Labels = map[string]string{"nebula.dev/project": name}
	}
	if budget != "" {
		ns.Annotations = map[string]string{"nebula.dev/monthly-budget-usd": budget}
	}
	return ns
}

// clusterFixture is what a kind cluster looks like: two system namespaces and
// four projects, two of them without a usable budget.
func clusterFixture() []client.Object {
	return []client.Object{
		namespace("kube-system", false, ""),
		namespace("nebula-system", false, ""),
		namespace("support-assistant", true, "1000"),
		namespace("research-sandbox", true, "500"),
		namespace("zeta", true, ""),
		namespace("bad-budget", true, "lots"),
	}
}

// newTestServer returns a Server that reads the given objects from a fake client.
func newTestServer(t *testing.T, objs ...client.Object) *Server {
	t.Helper()
	c := fake.NewClientBuilder().WithScheme(NewScheme()).WithObjects(objs...).Build()
	return NewServer(c, c, c)
}

// get sends a GET through the full API handler of s.
func get(t *testing.T, s *Server, target string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, target, nil)
	rec := httptest.NewRecorder()
	NewHandler(s).ServeHTTP(rec, req)
	return rec
}

func decodeProjects(t *testing.T, rec *httptest.ResponseRecorder) ProjectList {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var list ProjectList
	if err := json.NewDecoder(rec.Body).Decode(&list); err != nil {
		t.Fatalf("body is not a ProjectList: %v", err)
	}
	return list
}

func projectNames(list ProjectList) []string {
	var out []string
	for _, p := range list.Items {
		out = append(out, p.Name)
	}
	return out
}

func TestListProjectsOnlyLabelledNamespaces(t *testing.T) {
	list := decodeProjects(t, get(t, newTestServer(t, clusterFixture()...), "/api/v1/projects"))

	want := []string{"bad-budget", "research-sandbox", "support-assistant", "zeta"}
	if got := projectNames(list); !slices.Equal(got, want) {
		t.Errorf("projects = %v, want %v (sorted, no system namespaces)", got, want)
	}
	if list.NextCursor != nil {
		t.Errorf("nextCursor = %q, want nil: everything fits on one page", *list.NextCursor)
	}
}

func TestListProjectsBudget(t *testing.T) {
	list := decodeProjects(t, get(t, newTestServer(t, clusterFixture()...), "/api/v1/projects"))

	want := map[string]float32{
		"support-assistant": 1000,
		"research-sandbox":  500,
		"zeta":              0, // no annotation
		"bad-budget":        0, // annotation is not a number
	}
	for _, p := range list.Items {
		if p.MonthlyBudgetUsd != want[p.Name] {
			t.Errorf("%s: monthlyBudgetUsd = %v, want %v", p.Name, p.MonthlyBudgetUsd, want[p.Name])
		}
	}
}

func TestListProjectsPages(t *testing.T) {
	s := newTestServer(t, clusterFixture()...)

	page1 := decodeProjects(t, get(t, s, "/api/v1/projects?limit=3"))
	if got, want := projectNames(page1), []string{"bad-budget", "research-sandbox", "support-assistant"}; !slices.Equal(got, want) {
		t.Errorf("page 1 = %v, want %v", got, want)
	}
	if page1.NextCursor == nil {
		t.Fatal("page 1: nextCursor is nil, want a cursor")
	}

	page2 := decodeProjects(t, get(t, s, "/api/v1/projects?limit=3&cursor="+*page1.NextCursor))
	if got, want := projectNames(page2), []string{"zeta"}; !slices.Equal(got, want) {
		t.Errorf("page 2 = %v, want %v", got, want)
	}
	if page2.NextCursor != nil {
		t.Errorf("page 2: nextCursor = %q, want nil", *page2.NextCursor)
	}
}

func TestListProjectsEmpty(t *testing.T) {
	rec := get(t, newTestServer(t, namespace("kube-system", false, "")), "/api/v1/projects")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var raw map[string]json.RawMessage
	if err := json.NewDecoder(rec.Body).Decode(&raw); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	if got := string(raw["items"]); got != "[]" {
		t.Errorf("items = %s, want []", got)
	}
	if got := string(raw["nextCursor"]); got != "null" {
		t.Errorf("nextCursor = %s, want null", got)
	}
}

func TestListProjectsBadParameters(t *testing.T) {
	s := newTestServer(t, clusterFixture()...)
	for _, target := range []string{
		"/api/v1/projects?limit=0",
		"/api/v1/projects?limit=501",
		"/api/v1/projects?cursor=!!!",
		"/api/v1/projects?cursor=aGVsbG8", // base64 of "hello": not JSON
	} {
		t.Run(target, func(t *testing.T) {
			rec := get(t, s, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body)
			}
			p := decodeProblem(t, rec)
			if p.Type != problemTypeBase+"invalid-request" || p.Title != "Invalid request" {
				t.Errorf("type, title = %q, %q; want the mock's invalid-request problem", p.Type, p.Title)
			}
		})
	}
}

// When the cache cannot answer, the client should retry later: 503, not 500.
func TestListProjectsReaderFails(t *testing.T) {
	c := fake.NewClientBuilder().
		WithScheme(NewScheme()).
		WithInterceptorFuncs(interceptor.Funcs{
			List: func(context.Context, client.WithWatch, client.ObjectList, ...client.ListOption) error {
				return errors.New("cache not synced")
			},
		}).
		Build()

	rec := get(t, NewServer(c, c, c), "/api/v1/projects")
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503; body: %s", rec.Code, rec.Body)
	}
	p := decodeProblem(t, rec)
	if p.Type != problemTypeBase+"unavailable" || p.Title != "Service unavailable" {
		t.Errorf("type, title = %q, %q; want the mock's unavailable problem", p.Type, p.Title)
	}
	if strings.Contains(p.Detail, "cache not synced") {
		t.Errorf("detail leaks the internal error %q", p.Detail)
	}
}
