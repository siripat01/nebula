package placement

import (
	"errors"
	"slices"
	"strings"
	"testing"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// testCluster offers one pool at price, with `waiting` items in its queue.
func testCluster(name, pool, price string, waiting int32) nebulav1alpha1.Cluster {
	return nebulav1alpha1.Cluster{
		ObjectMeta: metav1.ObjectMeta{Name: name},
		Spec: nebulav1alpha1.ClusterSpec{
			Pools: []nebulav1alpha1.PoolOffer{{Name: pool, Capacity: "on-demand", UsdPerHour: price}},
		},
		Status: nebulav1alpha1.ClusterStatus{Queue: &nebulav1alpha1.Queue{Waiting: waiting}},
	}
}

func testSpec(pool string, minReplicas int32) nebulav1alpha1.ModelDeploymentSpec {
	return nebulav1alpha1.ModelDeploymentSpec{
		Pool:     pool,
		Replicas: nebulav1alpha1.ReplicaRange{Min: minReplicas, Max: 4},
	}
}

func TestPlaceOrder(t *testing.T) {
	noStatus := testCluster("new", "l4", "0.50", 0)
	noStatus.Status = nebulav1alpha1.ClusterStatus{}

	twoPools := testCluster("both", "t4", "0.10", 0)
	twoPools.Spec.Pools = append(twoPools.Spec.Pools,
		nebulav1alpha1.PoolOffer{Name: "l4", Capacity: "spot", UsdPerHour: "0.60"})

	tests := []struct {
		name     string
		clusters []nebulav1alpha1.Cluster
		want     []string // cluster names, best first
	}{
		{"only one", []nebulav1alpha1.Cluster{testCluster("a", "l4", "0.80", 0)}, []string{"a"}},
		{"cheapest wins", []nebulav1alpha1.Cluster{
			testCluster("a", "l4", "0.80", 0), testCluster("b", "l4", "0.71", 0),
		}, []string{"b", "a"}},
		{"cheapest wins even with a longer queue", []nebulav1alpha1.Cluster{
			testCluster("a", "l4", "0.80", 0), testCluster("b", "l4", "0.71", 9),
		}, []string{"b", "a"}},
		{"prices compare as numbers", []nebulav1alpha1.Cluster{
			testCluster("a", "l4", "10.00", 0), testCluster("b", "l4", "9.00", 0),
		}, []string{"b", "a"}},
		{"shorter queue breaks a price tie", []nebulav1alpha1.Cluster{
			testCluster("a", "l4", "0.80", 5), testCluster("b", "l4", "0.80", 1),
		}, []string{"b", "a"}},
		{"name breaks a full tie", []nebulav1alpha1.Cluster{
			testCluster("b", "l4", "0.80", 1), testCluster("a", "l4", "0.80", 1),
		}, []string{"a", "b"}},
		{"clusters without the pool are left out", []nebulav1alpha1.Cluster{
			testCluster("a", "t4", "0.10", 0), testCluster("b", "l4", "0.80", 0),
		}, []string{"b"}},
		{"finds the pool among several", []nebulav1alpha1.Cluster{twoPools}, []string{"both"}},
		{"no status yet counts as an empty queue", []nebulav1alpha1.Cluster{
			testCluster("a", "l4", "0.50", 1), noStatus,
		}, []string{"new", "a"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Place(testSpec("l4", 1), tt.clusters)
			if err != nil {
				t.Fatalf("Place: %v", err)
			}
			var names []string
			for _, c := range got.Candidates {
				names = append(names, c.Cluster)
				if c.Pool != "l4" {
					t.Errorf("candidate %s has pool %q, want l4", c.Cluster, c.Pool)
				}
			}
			if !slices.Equal(names, tt.want) {
				t.Errorf("candidates = %v, want %v", names, tt.want)
			}
			if got.Chosen.Cluster != tt.want[0] {
				t.Errorf("chosen = %q, want %q", got.Chosen.Cluster, tt.want[0])
			}
		})
	}
}

func TestPlaceCost(t *testing.T) {
	clusters := []nebulav1alpha1.Cluster{testCluster("a", "l4", "0.50", 0)}

	for _, tt := range []struct {
		name string
		min  int32
		want float64
	}{
		{"one replica", 1, 0.5},
		{"three replicas", 3, 1.5},
		{"scale to zero is priced as one", 0, 0.5},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Place(testSpec("l4", tt.min), clusters)
			if err != nil {
				t.Fatalf("Place: %v", err)
			}
			if got.Chosen.UsdPerHour != tt.want {
				t.Errorf("usdPerHour = %v, want %v", got.Chosen.UsdPerHour, tt.want)
			}
		})
	}
}

func TestPlaceNoCluster(t *testing.T) {
	for name, clusters := range map[string][]nebulav1alpha1.Cluster{
		"no clusters at all": nil,
		"none has the pool":  {testCluster("a", "t4", "0.10", 0)},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Place(testSpec("h100", 1), clusters)
			if !errors.Is(err, ErrNoCluster) {
				t.Fatalf("err = %v, want one that wraps ErrNoCluster", err)
			}
			if !strings.Contains(err.Error(), "h100") {
				t.Errorf("err = %q, want it to name the pool h100", err)
			}
		})
	}
}

// A price we cannot read is our fault, not the caller's, so it must not look
// like ErrNoCluster.
func TestPlaceBadPrice(t *testing.T) {
	_, err := Place(testSpec("l4", 1), []nebulav1alpha1.Cluster{testCluster("a", "l4", "cheap", 0)})
	if err == nil {
		t.Fatal("err = nil, want the price error")
	}
	if errors.Is(err, ErrNoCluster) {
		t.Errorf("err = %v, must not be ErrNoCluster", err)
	}
}
