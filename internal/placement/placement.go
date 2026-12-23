// Package placement decides which cluster a deployment runs on. It only
// computes: no Kubernetes calls and no clock, so the same input always gives
// the same answer.
package placement

import (
	"cmp"
	"errors"
	"fmt"
	"slices"
	"strconv"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// ErrNoCluster means no cluster offers the requested pool. The caller asked
// for something that does not exist, so the API answers 400.
var ErrNoCluster = errors.New("no cluster offers the pool")

// Candidate is one cluster that could run the deployment.
type Candidate struct {
	Cluster    string
	Pool       string
	UsdPerHour float64 // the whole deployment at its minimum size
	Waiting    int32   // work already queued on the cluster
}

// Placement is the decision, with every option it was chosen from.
type Placement struct {
	Chosen     Candidate
	Candidates []Candidate // best first, so Candidates[0] is Chosen
}

// Place picks the cheapest cluster that offers spec.Pool. At the same price the
// shorter queue wins, then the cluster name, so the answer never flips.
func Place(spec nebulav1alpha1.ModelDeploymentSpec, clusters []nebulav1alpha1.Cluster) (Placement, error) {
	var candidates []Candidate

	// TODO(you) 1: collect the candidates.
	// Look at every cluster, and every pool in its Spec.Pools. When the pool's
	// name is the one spec asks for, call newCandidate and append the result.
	// newCandidate can fail: return that error.

	for _, candidate := range clusters {
		for _, pool := range candidate.Spec.Pools {
			if pool.Name == spec.Pool {
				result, err := newCandidate(spec, candidate, pool)
				if err != nil {
					return Placement{}, err
				}
				candidates = append(candidates, result)
			}
		}
	}

	// TODO(you) 2: nobody offers the pool.
	// Return an error that wraps ErrNoCluster and names the pool (%w and %q).

	if len(candidates) < 1 {
		return Placement{}, fmt.Errorf("%w %q", ErrNoCluster, spec.Pool)
	}

	// TODO(you) 3: sort candidates, best first.
	// slices.SortFunc, as in ListClusters, but with three rules:
	// price, then Waiting, then Cluster. cmp.Or returns the first value that is
	// not zero, and cmp.Compare returns zero for a tie.

	slices.SortFunc(candidates, func(a, b Candidate) int {
		return cmp.Or(
			cmp.Compare(a.UsdPerHour, b.UsdPerHour),
			cmp.Compare(a.Waiting, b.Waiting),
			cmp.Compare(a.Cluster, b.Cluster),
		)
	},
	)
	// TODO(you) 4: return the Placement. This line is only here so it compiles.
	return Placement{Candidates: candidates, Chosen: candidates[0]}, nil
}

// newCandidate prices spec on one pool of cluster c.
func newCandidate(spec nebulav1alpha1.ModelDeploymentSpec, c nebulav1alpha1.Cluster, pool nebulav1alpha1.PoolOffer) (Candidate, error) {
	price, err := strconv.ParseFloat(pool.UsdPerHour, 64)
	if err != nil {
		return Candidate{}, fmt.Errorf("price of pool %q on cluster %q: %w", pool.Name, c.Name, err)
	}

	out := Candidate{
		Cluster:    c.Name,
		Pool:       pool.Name,
		UsdPerHour: price * float64(max(spec.Replicas.Min, 1)),
	}
	if c.Status.Queue != nil {
		out.Waiting = c.Status.Queue.Waiting
	}
	return out, nil
}
