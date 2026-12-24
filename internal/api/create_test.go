package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

const dryRunPath = "/api/v1/projects/support-assistant/deployments?dryRun=true"

// validSpec is a body the API accepts. Tests change one field at a time.
func validSpec() DeploymentSpec {
	return DeploymentSpec{
		Name:     "new-bot",
		Model:    "models/qwen3-8b-support",
		Runtime:  Vllm,
		Tier:     Interactive,
		Pool:     "l4-ondemand",
		Replicas: ReplicaRange{Min: 1, Max: 4},
		Slo:      Slo{TtftP95Ms: 800},
	}
}

func post(t *testing.T, s *Server, target string, spec DeploymentSpec) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(spec)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, target, strings.NewReader(string(body)))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	NewHandler(s).ServeHTTP(rec, req)
	return rec
}

// pricedCluster is a cluster that offers the l4-ondemand pool at price.
func pricedCluster(name, price string) *nebulav1alpha1.Cluster {
	c := clusterAt(name, "gcp", "spoke", testNow)
	c.Spec.Pools = []nebulav1alpha1.PoolOffer{{Name: "l4-ondemand", Capacity: "on-demand", UsdPerHour: price}}
	return c
}

func createFixture() []client.Object {
	return append(clusterFixture(), pricedCluster("eks-spoke", "0.80"), pricedCluster("gke-spoke", "0.71"))
}

func TestValidateSpec(t *testing.T) {
	if err := validateSpec(validSpec()); err != nil {
		t.Fatalf("valid spec: %v", err)
	}
	scaleToZero := validSpec()
	scaleToZero.Replicas = ReplicaRange{Min: 0, Max: 1}
	if err := validateSpec(scaleToZero); err != nil {
		t.Errorf("min 0 is allowed: %v", err)
	}

	tests := []struct {
		name   string
		change func(*DeploymentSpec)
		want   string // the message must name the field
	}{
		{"empty name", func(s *DeploymentSpec) { s.Name = "" }, "name"},
		{"name with capitals", func(s *DeploymentSpec) { s.Name = "MyBot" }, "name"},
		{"name too long", func(s *DeploymentSpec) { s.Name = strings.Repeat("a", 64) }, "name"},
		{"empty model", func(s *DeploymentSpec) { s.Model = "" }, "model"},
		{"empty pool", func(s *DeploymentSpec) { s.Pool = "" }, "pool"},
		{"unknown runtime", func(s *DeploymentSpec) { s.Runtime = "ollama" }, "runtime"},
		{"unknown tier", func(s *DeploymentSpec) { s.Tier = "gold" }, "tier"},
		{"negative min", func(s *DeploymentSpec) { s.Replicas.Min = -1 }, "replicas.min"},
		{"max is zero", func(s *DeploymentSpec) { s.Replicas = ReplicaRange{Min: 0, Max: 0} }, "replicas.max"},
		{"max below min", func(s *DeploymentSpec) { s.Replicas = ReplicaRange{Min: 3, Max: 2} }, "replicas.max"},
		{"huge max", func(s *DeploymentSpec) { s.Replicas.Max = 1 << 40 }, "replicas.max"},
		{"zero latency target", func(s *DeploymentSpec) { s.Slo.TtftP95Ms = 0 }, "slo.ttftP95Ms"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			spec := validSpec()
			tt.change(&spec)
			err := validateSpec(spec)
			if err == nil {
				t.Fatal("err = nil, want an error")
			}
			if !strings.Contains(err.Error(), tt.want) {
				t.Errorf("err = %q, want it to name %q", err, tt.want)
			}
		})
	}
}

func TestDryRun(t *testing.T) {
	s := newTestServer(t, createFixture()...)

	rec := post(t, s, dryRunPath, validSpec())
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var p Placement
	if err := json.NewDecoder(rec.Body).Decode(&p); err != nil {
		t.Fatal(err)
	}
	if p.Chosen.Cluster != "gke-spoke" || p.Chosen.UsdPerHour != 0.71 || p.Chosen.Reason == "" {
		t.Errorf("chosen = %+v, want gke-spoke at 0.71 with a reason", p.Chosen)
	}
	if len(p.Candidates) != 2 {
		t.Errorf("candidates = %d, want 2", len(p.Candidates))
	}

	var list nebulav1alpha1.ModelDeploymentList
	if err := s.reader.List(context.Background(), &list); err != nil {
		t.Fatal(err)
	}
	if len(list.Items) != 0 {
		t.Errorf("a dry run created %d deployments, want 0", len(list.Items))
	}
}

func TestDryRunBadRequest(t *testing.T) {
	noSuchPool := validSpec()
	noSuchPool.Pool = "h100"
	badTier := validSpec()
	badTier.Tier = "gold"

	for _, tt := range []struct {
		name string
		spec DeploymentSpec
		want string // in the detail
	}{
		{"no cluster has the pool", noSuchPool, "h100"},
		{"invalid spec", badTier, "tier"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			rec := post(t, newTestServer(t, createFixture()...), dryRunPath, tt.spec)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body)
			}
			if p := decodeProblem(t, rec); !strings.Contains(p.Detail, tt.want) {
				t.Errorf("detail = %q, want it to mention %q", p.Detail, tt.want)
			}
		})
	}
}

// The preview must not promise a create that would answer 409.
func TestDryRunNameTaken(t *testing.T) {
	taken := modelDeployment("support-assistant", "new-bot")
	s := newTestServer(t, append(createFixture(), taken)...)

	rec := post(t, s, dryRunPath, validSpec())
	if rec.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body: %s", rec.Code, rec.Body)
	}
	if p := decodeProblem(t, rec); !strings.Contains(p.Detail, "new-bot") {
		t.Errorf("detail = %q, want it to name new-bot", p.Detail)
	}
}

func TestDryRunNameCheckFails(t *testing.T) {
	c, _ := readerWith(errors.New("connection refused"), createFixture()...)

	rec := post(t, NewServer(c, c, c), dryRunPath, validSpec())
	if rec.Code != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want 503; body: %s", rec.Code, rec.Body)
	}
}

func TestDryRunNotAProject(t *testing.T) {
	for _, project := range []string{"no-such-project", "kube-system"} {
		t.Run(project, func(t *testing.T) {
			target := "/api/v1/projects/" + project + "/deployments?dryRun=true"
			wantNotFound(t, post(t, newTestServer(t, createFixture()...), target, validSpec()))
		})
	}
}

// A price we cannot read is our fault: 500, and the detail stays in our logs.
func TestDryRunBadPriceIsOurFault(t *testing.T) {
	s := newTestServer(t, append(clusterFixture(), pricedCluster("gke-spoke", "cheap"))...)

	rec := post(t, s, dryRunPath, validSpec())
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500; body: %s", rec.Code, rec.Body)
	}
	if strings.Contains(rec.Body.String(), "cheap") {
		t.Errorf("body leaks the internal error: %s", rec.Body)
	}
}

func TestDryRunReaderFails(t *testing.T) {
	c := fake.NewClientBuilder().
		WithScheme(NewScheme()).
		WithObjects(createFixture()...).
		WithInterceptorFuncs(interceptor.Funcs{
			List: func(context.Context, client.WithWatch, client.ObjectList, ...client.ListOption) error {
				return errors.New("cache not synced")
			},
		}).
		Build()

	rec := post(t, NewServer(c, c, c), dryRunPath, validSpec())
	if rec.Code != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want 503; body: %s", rec.Code, rec.Body)
	}
}

const createPath = "/api/v1/projects/support-assistant/deployments"

func decodeCreated(t *testing.T, rec *httptest.ResponseRecorder) Deployment {
	t.Helper()
	if rec.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201; body: %s", rec.Code, rec.Body)
	}
	var d Deployment
	if err := json.NewDecoder(rec.Body).Decode(&d); err != nil {
		t.Fatal(err)
	}
	return d
}

// dryRun is optional, so the handler must not read it without a nil check.
func TestCreate(t *testing.T) {
	for _, query := range []string{"", "?dryRun=false"} {
		t.Run("query "+query, func(t *testing.T) {
			s := newTestServer(t, createFixture()...)

			got := decodeCreated(t, post(t, s, createPath+query, validSpec()))
			if got.Name != "new-bot" || got.Pool != "l4-ondemand" || got.Replicas.Max != 4 {
				t.Errorf("body = %+v, want the requested deployment", got)
			}
			if got.Status.Phase != DeploymentPhasePending {
				t.Errorf("phase = %q, want Pending: nothing runs yet", got.Status.Phase)
			}
			if got.Cluster != "gke-spoke" || got.Cloud != Gcp {
				t.Errorf("cluster, cloud = %q, %q; want gke-spoke, gcp", got.Cluster, got.Cloud)
			}

			var md nebulav1alpha1.ModelDeployment
			key := client.ObjectKey{Namespace: "support-assistant", Name: "new-bot"}
			if err := s.reader.Get(context.Background(), key, &md); err != nil {
				t.Fatalf("the resource is not in Kubernetes: %v", err)
			}
			if md.Spec != specFrom(validSpec()) {
				t.Errorf("spec = %+v, want %+v", md.Spec, specFrom(validSpec()))
			}
		})
	}
}

// The create response and a later GET must agree, or the console would show
// the cluster once and then lose it.
func TestCreateThenGet(t *testing.T) {
	s := newTestServer(t, createFixture()...)
	created := decodeCreated(t, post(t, s, createPath, validSpec()))

	rec := get(t, s, createPath+"/new-bot")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var got Deployment
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if got != created {
		t.Errorf("GET = %+v\nwant the created %+v", got, created)
	}
}

func TestCreateDuplicate(t *testing.T) {
	s := newTestServer(t, createFixture()...)
	decodeCreated(t, post(t, s, createPath, validSpec()))

	second := validSpec()
	second.Model = "models/other"
	rec := post(t, s, createPath, second)
	if rec.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body: %s", rec.Code, rec.Body)
	}
	if p := decodeProblem(t, rec); !strings.Contains(p.Detail, "new-bot") {
		t.Errorf("detail = %q, want it to name new-bot", p.Detail)
	}

	var md nebulav1alpha1.ModelDeployment
	key := client.ObjectKey{Namespace: "support-assistant", Name: "new-bot"}
	if err := s.reader.Get(context.Background(), key, &md); err != nil {
		t.Fatal(err)
	}
	if md.Spec.Model != validSpec().Model {
		t.Errorf("model = %q: the second create changed the first deployment", md.Spec.Model)
	}
}

// A name is unique inside one project, not across all of them.
func TestCreateSameNameInAnotherProject(t *testing.T) {
	s := newTestServer(t, createFixture()...)
	decodeCreated(t, post(t, s, createPath, validSpec()))
	decodeCreated(t, post(t, s, "/api/v1/projects/research-sandbox/deployments", validSpec()))
}

func TestCreateWriterFails(t *testing.T) {
	c := fake.NewClientBuilder().
		WithScheme(NewScheme()).
		WithObjects(createFixture()...).
		WithInterceptorFuncs(interceptor.Funcs{
			Create: func(context.Context, client.WithWatch, client.Object, ...client.CreateOption) error {
				return errors.New("connection refused")
			},
		}).
		Build()

	rec := post(t, NewServer(c, c, c), createPath, validSpec())
	if rec.Code != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want 503; body: %s", rec.Code, rec.Body)
	}
}
