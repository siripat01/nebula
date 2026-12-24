package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// testNow is the fixed "now" of the cluster tests, so connected does not depend
// on when the test runs.
var testNow = time.Date(2026, 12, 14, 9, 30, 0, 0, time.UTC)

// clusterAt builds a Cluster resource. A zero lastSeen means "never heard from".
func clusterAt(name, cloud, role string, lastSeen time.Time) *nebulav1alpha1.Cluster {
	c := &nebulav1alpha1.Cluster{
		ObjectMeta: metav1.ObjectMeta{Name: name},
		Spec: nebulav1alpha1.ClusterSpec{
			Cloud: cloud, Region: "us-central1", Role: role, GpuType: "L4",
		},
	}
	if !lastSeen.IsZero() {
		c.Status.LastSeen = &metav1.Time{Time: lastSeen}
	}
	return c
}

// newClusterServer is newTestServer with the clock fixed at testNow.
func newClusterServer(t *testing.T, objs ...client.Object) *Server {
	t.Helper()
	s := newTestServer(t, objs...)
	s.now = func() time.Time { return testNow }
	return s
}

func decodeClusters(t *testing.T, rec *httptest.ResponseRecorder) ClusterList {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
	}
	var list ClusterList
	if err := json.NewDecoder(rec.Body).Decode(&list); err != nil {
		t.Fatalf("body is not a ClusterList: %v", err)
	}
	return list
}

func clusterNames(list ClusterList) []string {
	var out []string
	for _, c := range list.Items {
		out = append(out, c.Name)
	}
	return out
}

func TestListClustersMapsSpecAndStatus(t *testing.T) {
	c := clusterAt("gke-spoke", "gcp", "spoke", testNow.Add(-10*time.Second))
	c.Status.GPUs = &nebulav1alpha1.GPUCount{Total: 12, Busy: 8}
	c.Status.Queue = &nebulav1alpha1.Queue{Waiting: 1, Reason: "waiting for a spot L4"}

	list := decodeClusters(t, get(t, newClusterServer(t, c), "/api/v1/clusters"))
	if len(list.Items) != 1 {
		t.Fatalf("got %d items, want 1", len(list.Items))
	}
	got := list.Items[0]

	if got.Name != "gke-spoke" || got.Cloud != Gcp || got.Region != "us-central1" || got.Role != Spoke {
		t.Errorf("identity = %q %q %q %q, want gke-spoke gcp us-central1 spoke",
			got.Name, got.Cloud, got.Region, got.Role)
	}
	if got.Gpus != (ClusterGpus{Total: 12, Busy: 8, Type: "L4"}) {
		t.Errorf("gpus = %+v, want {Total:12 Busy:8 Type:L4}", got.Gpus)
	}
	if got.Queue.Waiting != 1 || got.Queue.Reason == nil || *got.Queue.Reason != "waiting for a spot L4" {
		t.Errorf("queue = %+v, want waiting 1 with the reason", got.Queue)
	}
	if !got.LastSeen.Equal(testNow.Add(-10 * time.Second)) {
		t.Errorf("lastSeen = %v, want %v", got.LastSeen, testNow.Add(-10*time.Second))
	}
	if !got.Connected {
		t.Error("connected = false, want true: last seen 10 s ago")
	}
}

// A new cluster has no status yet: the controller has not written it.
func TestListClustersEmptyStatus(t *testing.T) {
	c := clusterAt("eks-spoke", "aws", "spoke", time.Time{})

	rec := get(t, newClusterServer(t, c), "/api/v1/clusters")
	if !json.Valid(rec.Body.Bytes()) {
		t.Fatalf("body is not JSON: %s", rec.Body)
	}
	var raw struct {
		Items []struct {
			Queue map[string]json.RawMessage `json:"queue"`
		} `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil || len(raw.Items) != 1 {
		t.Fatalf("decode: %v; body: %s", err, rec.Body)
	}
	if _, ok := raw.Items[0].Queue["reason"]; ok {
		t.Errorf("queue has a reason, want it absent when nothing waits: %s", rec.Body)
	}

	got := decodeClusters(t, rec).Items[0]
	if got.Gpus != (ClusterGpus{Total: 0, Busy: 0, Type: "L4"}) {
		t.Errorf("gpus = %+v, want {Total:0 Busy:0 Type:L4}", got.Gpus)
	}
	if got.Queue.Waiting != 0 {
		t.Errorf("queue.waiting = %d, want 0", got.Queue.Waiting)
	}
	if got.Connected {
		t.Error("connected = true, want false: never seen")
	}
}

func TestListClustersConnected(t *testing.T) {
	tests := []struct {
		name string
		ago  time.Duration
		want bool
	}{
		{"just now", 0, true},
		{"59 s ago", 59 * time.Second, true},
		{"60 s ago", 60 * time.Second, true},
		{"61 s ago", 61 * time.Second, false},
		{"an hour ago", time.Hour, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := clusterAt("c", "gcp", "spoke", testNow.Add(-tt.ago))
			got := decodeClusters(t, get(t, newClusterServer(t, c), "/api/v1/clusters")).Items[0]
			if got.Connected != tt.want {
				t.Errorf("connected = %v, want %v", got.Connected, tt.want)
			}
		})
	}
}

func TestListClustersPages(t *testing.T) {
	s := newClusterServer(t,
		clusterAt("gke-spoke", "gcp", "spoke", testNow),
		clusterAt("eks-spoke", "aws", "spoke", testNow),
		clusterAt("gke-hub", "gcp", "hub", testNow),
	)

	first := decodeClusters(t, get(t, s, "/api/v1/clusters?limit=2"))
	if got, want := clusterNames(first), []string{"eks-spoke", "gke-hub"}; !slices.Equal(got, want) {
		t.Fatalf("page 1 = %v, want %v", got, want)
	}
	if first.NextCursor == nil {
		t.Fatal("page 1 nextCursor = nil, want a cursor")
	}

	second := decodeClusters(t, get(t, s, "/api/v1/clusters?limit=2&cursor="+*first.NextCursor))
	if got, want := clusterNames(second), []string{"gke-spoke"}; !slices.Equal(got, want) {
		t.Fatalf("page 2 = %v, want %v", got, want)
	}
	if second.NextCursor != nil {
		t.Errorf("page 2 nextCursor = %q, want nil", *second.NextCursor)
	}
}

func TestListClustersEmpty(t *testing.T) {
	rec := get(t, newClusterServer(t), "/api/v1/clusters")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	if string(raw["items"]) != "[]" {
		t.Errorf("items = %s, want []", raw["items"])
	}
}

func TestListClustersBadParameters(t *testing.T) {
	for _, q := range []string{"limit=0", "limit=501", "cursor=!!!"} {
		t.Run(q, func(t *testing.T) {
			rec := get(t, newClusterServer(t), "/api/v1/clusters?"+q)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400; body: %s", rec.Code, rec.Body)
			}
		})
	}
}

func TestListClustersReaderFails(t *testing.T) {
	c := fake.NewClientBuilder().
		WithScheme(NewScheme()).
		WithInterceptorFuncs(interceptor.Funcs{
			List: func(context.Context, client.WithWatch, client.ObjectList, ...client.ListOption) error {
				return errors.New("cache not synced")
			},
		}).
		Build()

	rec := get(t, NewServer(c, c, c), "/api/v1/clusters")
	if rec.Code != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want 503; body: %s", rec.Code, rec.Body)
	}
}

// The controller may write a queue with nothing waiting. The contract says the
// reason is absent then, not an empty string.
func TestListClustersEmptyReasonIsAbsent(t *testing.T) {
	c := clusterAt("gke-spoke", "gcp", "spoke", testNow)
	c.Status.Queue = &nebulav1alpha1.Queue{Waiting: 0}

	got := decodeClusters(t, get(t, newClusterServer(t, c), "/api/v1/clusters")).Items[0]
	if got.Queue.Reason != nil {
		t.Errorf("queue.reason = %q, want nil", *got.Queue.Reason)
	}
}
