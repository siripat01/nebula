package api

import (
	"cmp"
	"context"
	"slices"
	"time"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

const heartbeatTimeout = 60 * time.Second

// clusterFrom maps a Cluster resource to the API's Cluster.
func (s *Server) clusterFrom(c nebulav1alpha1.Cluster) Cluster {
	out := Cluster{
		Name:   c.Name,
		Cloud:  Cloud(c.Spec.Cloud),
		Region: c.Spec.Region,
		Role:   ClusterRole(c.Spec.Role),
		Gpus:   ClusterGpus{Type: c.Spec.GpuType}, // Total/Busy start at 0
	}

	if g := c.Status.GPUs; g != nil {
		out.Gpus.Total = int(g.Total)
		out.Gpus.Busy = int(g.Busy)
	}

	if q := c.Status.Queue; q != nil {
		out.Queue.Waiting = int(q.Waiting)
		if q.Reason != "" {
			r := q.Reason
			out.Queue.Reason = &r
		}
	}

	if c.Status.LastSeen != nil {
		out.LastSeen = c.Status.LastSeen.Time
		out.Connected = s.now().Sub(c.Status.LastSeen.Time) <= heartbeatTimeout
	}

	return out
}

// ListClusters implements [StrictServerInterface].
func (s *Server) ListClusters(ctx context.Context, req ListClustersRequestObject) (ListClustersResponseObject, error) {
	limit, err := pageLimit(req.Params.Limit)
	if err != nil {
		return ListClusters400ApplicationProblemPlusJSONResponse{badRequest(err.Error())}, nil
	}

	var list nebulav1alpha1.ClusterList
	if err := s.reader.List(ctx, &list); err != nil {
		return ListClusters503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}
	slices.SortFunc(list.Items, func(a, b nebulav1alpha1.Cluster) int {
		return cmp.Compare(a.Name, b.Name)
	})

	page, next, err := paginate(list.Items, limit, req.Params.Cursor,
		func(c nebulav1alpha1.Cluster) projectKey { return projectKey{Name: c.Name} },
		func(a, b projectKey) int { return cmp.Compare(a.Name, b.Name) },
	)
	if err != nil {
		return ListClusters400ApplicationProblemPlusJSONResponse{badRequest("invalid cursor")}, nil
	}

	items := make([]Cluster, 0, len(page))
	for _, c := range page {
		items = append(items, s.clusterFrom(c))
	}

	return ListClusters200JSONResponse{Items: items, NextCursor: next}, nil
}
