package api

import (
	"cmp"
	"context"
	"errors"
	"slices"
	"strconv"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

type workloadKey struct {
	Usd  float32 `json:"u"`
	Name string  `json:"n"`
}

// clusterSpecs maps each cluster's name to its spec.
func (s *Server) clusterSpecs(ctx context.Context) (map[string]nebulav1alpha1.ClusterSpec, error) {
	var list nebulav1alpha1.ClusterList
	if err := s.reader.List(ctx, &list); err != nil {
		return nil, err
	}
	out := make(map[string]nebulav1alpha1.ClusterSpec, len(list.Items))
	for _, c := range list.Items {
		out[c.Name] = c.Spec
	}
	return out, nil
}

// workloadPhase maps a deployment's phase to a workload's. A deployment that is
// Scaling still serves, so it counts as Running.
func workloadPhase(deploymentPhase string) WorkloadPhase {
	switch deploymentPhase {
	case "Ready", "Scaling":
		return WorkloadPhaseRunning
	case "Failed":
		return WorkloadPhaseFailed
	default:
		return WorkloadPhasePending
	}
}

// workloadFrom maps a ModelDeployment to a row of the workloads table. cluster
// is the spec of the cluster it runs on (zero before placement). Each ready
// replica uses one GPU and costs the pool's price on that cluster.
func workloadFrom(md nebulav1alpha1.ModelDeployment, cluster nebulav1alpha1.ClusterSpec) Workload {
	ready := int(md.Status.ReadyReplicas)
	w := Workload{
		Kind:    ModelDeployment,
		Name:    md.Name,
		Cluster: md.Status.Cluster,
		Gpus:    WorkloadGpus{Count: ready, Type: cluster.GpuType, Capacity: OnDemand},
		Status:  WorkloadStatus{Phase: workloadPhase(md.Status.Phase), Message: md.Status.Message},
	}
	for _, offer := range cluster.Pools {
		if offer.Name != md.Spec.Pool {
			continue
		}
		w.Gpus.Capacity = Capacity(offer.Capacity)
		// The CRD's pattern guarantees a number; a parse error leaves the price at 0.
		if price, err := strconv.ParseFloat(offer.UsdPerHour, 32); err == nil {
			w.UsdPerHour = float32(float64(ready) * price)
		}
	}
	return w
}

// ListWorkloads implements [StrictServerInterface].
func (s *Server) ListWorkloads(ctx context.Context, req ListWorkloadsRequestObject) (ListWorkloadsResponseObject, error) {
	limit, err := pageLimit(req.Params.Limit)
	if err != nil {
		return ListWorkloads400ApplicationProblemPlusJSONResponse{badRequest(err.Error())}, nil
	}
	if p := req.Params.Phase; p != nil && !p.Valid() {
		return ListWorkloads400ApplicationProblemPlusJSONResponse{badRequest("Invalid phase")}, nil
	}

	sortBy := Name // the default
	if req.Params.Sort != nil {
		sortBy = *req.Params.Sort
	}
	if !sortBy.Valid() {
		return ListWorkloads400ApplicationProblemPlusJSONResponse{badRequest("Invalid sort")}, nil
	}
	if err := s.project(ctx, req.Project); err != nil {
		if errors.Is(err, errProjectNotFound) {
			return ListWorkloads404ApplicationProblemPlusJSONResponse{notFound("project " + req.Project)}, nil
		}
		return ListWorkloads503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	var list nebulav1alpha1.ModelDeploymentList

	if err := s.reader.List(ctx, &list, client.InNamespace(req.Project)); err != nil {
		return ListWorkloads503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}
	specs, err := s.clusterSpecs(ctx)
	if err != nil {
		return ListWorkloads503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	all := make([]Workload, 0, len(list.Items))
	for _, md := range list.Items {
		w := workloadFrom(md, specs[md.Status.Cluster])
		if req.Params.Phase != nil && w.Status.Phase != *req.Params.Phase {
			continue // a phase was asked for, and this one isn't it
		}
		all = append(all, w)
	}

	compare := func(a, b workloadKey) int {
		switch sortBy {
		case MinusName:
			return cmp.Compare(b.Name, a.Name)
		case UsdPerHour:
			return cmp.Or(cmp.Compare(a.Usd, b.Usd), cmp.Compare(a.Name, b.Name))
		case MinusUsdPerHour:
			return cmp.Or(cmp.Compare(b.Usd, a.Usd), cmp.Compare(a.Name, b.Name))
		default: // Name
			return cmp.Compare(a.Name, b.Name)
		}
	}

	key := func(w Workload) workloadKey { return workloadKey{Usd: w.UsdPerHour, Name: w.Name} }

	slices.SortFunc(all, func(a, b Workload) int { return compare(key(a), key(b)) })

	page, next, err := paginate(all, limit, req.Params.Cursor, key, compare)
	if err != nil {
		return ListWorkloads400ApplicationProblemPlusJSONResponse{badRequest("invalid cursor")}, nil
	}

	return ListWorkloads200JSONResponse{Items: page, NextCursor: next}, nil
}
