package api

import (
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"sigs.k8s.io/controller-runtime/pkg/client"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// running builds a ModelDeployment on gke-spoke with the given pool, phase and
// ready replicas.
func running(namespace, name, pool, phase string, ready int32) *nebulav1alpha1.ModelDeployment {
	md := modelDeployment(namespace, name)
	md.Spec.Pool = pool
	md.Status = nebulav1alpha1.ModelDeploymentStatus{
		Phase: phase, Message: phase, ReadyReplicas: ready, Cluster: "gke-spoke",
	}
	return md
}

// workloadFixture: gke-spoke sells l4-ondemand at 0.80 and l4-spot at 0.28.
//
//	name       pool         phase    ready  usdPerHour
//	alpha      l4-ondemand  Ready    2      1.60
//	bravo      l4-spot      Ready    1      0.28
//	charlie    l4-spot      Pending  0      0
//	delta      l4-spot      Ready    2      0.56
//	echo       l4-spot      Ready    1      0.28  (ties with bravo)
//	foxtrot    l4-ondemand  Failed   0      0     (ties with charlie)
func workloadFixture() []client.Object {
	spoke := clusterAt("gke-spoke", "gcp", "spoke", testNow)
	spoke.Spec.Pools = []nebulav1alpha1.PoolOffer{
		{Name: "l4-ondemand", Capacity: "on-demand", UsdPerHour: "0.80"},
		{Name: "l4-spot", Capacity: "spot", UsdPerHour: "0.28"},
	}
	return append(clusterFixture(), spoke,
		running("support-assistant", "alpha", "l4-ondemand", "Ready", 2),
		running("support-assistant", "bravo", "l4-spot", "Ready", 1),
		running("support-assistant", "charlie", "l4-spot", "Pending", 0),
		running("support-assistant", "delta", "l4-spot", "Ready", 2),
		running("support-assistant", "echo", "l4-spot", "Ready", 1),
		running("support-assistant", "foxtrot", "l4-ondemand", "Failed", 0),
		running("research-sandbox", "other-project", "l4-spot", "Ready", 4),
	)
}

const workloadsPath = "/api/v1/projects/support-assistant/workloads"

func decodeWorkloads(t *testing.T, rec *httptest.ResponseRecorder) WorkloadList {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var list WorkloadList
	if err := json.NewDecoder(rec.Body).Decode(&list); err != nil {
		t.Fatalf("body is not a WorkloadList: %v", err)
	}
	return list
}

func workloadNames(list WorkloadList) []string {
	var out []string
	for _, w := range list.Items {
		out = append(out, w.Name)
	}
	return out
}

// workloads GETs target and returns the names in order.
func workloads(t *testing.T, target string) []string {
	t.Helper()
	return workloadNames(decodeWorkloads(t, get(t, newTestServer(t, workloadFixture()...), target)))
}

func TestListWorkloadsMapsDeployments(t *testing.T) {
	list := decodeWorkloads(t, get(t, newTestServer(t, workloadFixture()...), workloadsPath))
	i := slices.IndexFunc(list.Items, func(w Workload) bool { return w.Name == "alpha" })
	if i < 0 {
		t.Fatal("alpha missing")
	}
	w := list.Items[i]

	if w.Kind != ModelDeployment || w.Cluster != "gke-spoke" {
		t.Errorf("kind, cluster = %q, %q; want ModelDeployment, gke-spoke", w.Kind, w.Cluster)
	}
	if w.Gpus != (WorkloadGpus{Count: 2, Type: "L4", Capacity: OnDemand}) {
		t.Errorf("gpus = %+v, want {Count:2 Type:L4 Capacity:on-demand}", w.Gpus)
	}
	if w.Status.Phase != WorkloadPhaseRunning {
		t.Errorf("phase = %q, want Running (a Ready deployment is a running workload)", w.Status.Phase)
	}
	if math.Abs(float64(w.UsdPerHour)-1.60) > 1e-4 {
		t.Errorf("usdPerHour = %v, want 1.60 (2 ready × 0.80)", w.UsdPerHour)
	}
}

func TestListWorkloadsPhases(t *testing.T) {
	list := decodeWorkloads(t, get(t, newTestServer(t, workloadFixture()...), workloadsPath))
	want := map[string]WorkloadPhase{
		"alpha": WorkloadPhaseRunning, "charlie": WorkloadPhasePending, "foxtrot": WorkloadPhaseFailed,
	}
	for _, w := range list.Items {
		if p, ok := want[w.Name]; ok && w.Status.Phase != p {
			t.Errorf("%s phase = %q, want %q", w.Name, w.Status.Phase, p)
		}
	}
}

func TestListWorkloadsSort(t *testing.T) {
	tests := []struct {
		query string
		want  []string
	}{
		{"", []string{"alpha", "bravo", "charlie", "delta", "echo", "foxtrot"}},
		{"?sort=name", []string{"alpha", "bravo", "charlie", "delta", "echo", "foxtrot"}},
		{"?sort=-name", []string{"foxtrot", "echo", "delta", "charlie", "bravo", "alpha"}},
		// Equal prices fall back to name, A to Z, in both directions.
		{"?sort=-usdPerHour", []string{"alpha", "delta", "bravo", "echo", "charlie", "foxtrot"}},
		{"?sort=usdPerHour", []string{"charlie", "foxtrot", "bravo", "echo", "delta", "alpha"}},
	}
	for _, tt := range tests {
		t.Run(tt.query, func(t *testing.T) {
			if got := workloads(t, workloadsPath+tt.query); !slices.Equal(got, tt.want) {
				t.Errorf("got %v, want %v", got, tt.want)
			}
		})
	}
}

func TestListWorkloadsPhaseFilter(t *testing.T) {
	// The Overview's "Running now" table.
	got := workloads(t, workloadsPath+"?phase=Running&sort=-usdPerHour")
	if want := []string{"alpha", "delta", "bravo", "echo"}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
	if got := workloads(t, workloadsPath+"?phase=Succeeded"); len(got) != 0 {
		t.Errorf("phase=Succeeded got %v, want none", got)
	}
}

// bravo and echo cost the same, and limit=3 splits them across two pages.
// The cursor must remember the name too, or echo is lost or shown twice.
func TestListWorkloadsPagesSplitATie(t *testing.T) {
	s := newTestServer(t, workloadFixture()...)
	base := workloadsPath + "?sort=-usdPerHour&limit=3"

	first := decodeWorkloads(t, get(t, s, base))
	if got, want := workloadNames(first), []string{"alpha", "delta", "bravo"}; !slices.Equal(got, want) {
		t.Fatalf("page 1 = %v, want %v", got, want)
	}
	if first.NextCursor == nil {
		t.Fatal("page 1 nextCursor = nil, want a cursor")
	}
	second := decodeWorkloads(t, get(t, s, base+"&cursor="+*first.NextCursor))
	if got, want := workloadNames(second), []string{"echo", "charlie", "foxtrot"}; !slices.Equal(got, want) {
		t.Errorf("page 2 = %v, want %v", got, want)
	}
	if second.NextCursor != nil {
		t.Errorf("page 2 nextCursor = %q, want nil", *second.NextCursor)
	}
}

func TestListWorkloadsBadParameters(t *testing.T) {
	for _, q := range []string{"phase=Bogus", "sort=price", "limit=0", "cursor=!!!"} {
		t.Run(q, func(t *testing.T) {
			rec := get(t, newTestServer(t, workloadFixture()...), workloadsPath+"?"+q)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400; body: %s", rec.Code, rec.Body)
			}
		})
	}
}

func TestListWorkloadsNotAProject(t *testing.T) {
	for _, project := range []string{"no-such-project", "kube-system"} {
		t.Run(project, func(t *testing.T) {
			wantNotFound(t, get(t, newTestServer(t, workloadFixture()...), "/api/v1/projects/"+project+"/workloads"))
		})
	}
}
