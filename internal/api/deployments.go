package api

import (
	"cmp"
	"context"
	"errors"
	"slices"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"sigs.k8s.io/controller-runtime/pkg/client"

	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// deploymentFrom maps a ModelDeployment to the API's Deployment. cloud is the
// cloud of the cluster it runs on, or "" before placement.
func deploymentFrom(md nebulav1alpha1.ModelDeployment, cloud Cloud) Deployment {
	phase := DeploymentPhase(md.Status.Phase)
	if phase == "" {
		phase = DeploymentPhasePending // the controller has not written status yet
	}

	return Deployment{
		Name:    md.Name,
		Model:   md.Spec.Model,
		Runtime: Runtime(md.Spec.Runtime),
		Tier:    Tier(md.Spec.Tier),
		Pool:    md.Spec.Pool,
		Replicas: Replicas{
			Min:   int(md.Spec.Replicas.Min),
			Max:   int(md.Spec.Replicas.Max),
			Ready: int(md.Status.ReadyReplicas),
		},
		Slo:     Slo{TtftP95Ms: float32(md.Spec.SLO.TTFTP95Ms)},
		Status:  DeploymentStatus{Phase: phase, Message: md.Status.Message},
		Cluster: clusterOf(md),
		Cloud:   cloud,
		// The in-cluster URL until the chat proxy (Lesson 10b) gives a public one.
		Endpoint: md.Status.Endpoint,
		// Metrics and UsdPerHour stay zero until step 5 and Lesson 11.
	}
}

// clusterOf names the cluster md runs on, or "" before placement. Only the
// controller may write status, so the API records its choice as an annotation.
func clusterOf(md nebulav1alpha1.ModelDeployment) string {
	return cmp.Or(md.Status.Cluster, md.Annotations[clusterAnnotation])
}

// clouds maps each cluster's name to its cloud.
func (s *Server) clouds(ctx context.Context) (map[string]Cloud, error) {
	var list nebulav1alpha1.ClusterList
	if err := s.reader.List(ctx, &list); err != nil {
		return nil, err
	}
	out := make(map[string]Cloud, len(list.Items))
	for _, c := range list.Items {
		out[c.Name] = Cloud(c.Spec.Cloud)
	}
	return out, nil
}

// ListDeployments implements [StrictServerInterface].
func (s *Server) ListDeployments(ctx context.Context, req ListDeploymentsRequestObject) (ListDeploymentsResponseObject, error) {
	limit, err := pageLimit(req.Params.Limit)
	if err != nil {
		return ListDeployments400ApplicationProblemPlusJSONResponse{badRequest(err.Error())}, nil
	}

	if err := s.project(ctx, req.Project); err != nil {
		if errors.Is(err, errProjectNotFound) {
			return ListDeployments404ApplicationProblemPlusJSONResponse{notFound("project " + req.Project)}, nil
		}
		return ListDeployments503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	var list nebulav1alpha1.ModelDeploymentList
	if err := s.reader.List(ctx, &list, client.InNamespace(req.Project)); err != nil {
		return ListDeployments503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}
	clouds, err := s.clouds(ctx)
	if err != nil {
		return ListDeployments503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	slices.SortFunc(list.Items, func(a, b nebulav1alpha1.ModelDeployment) int {
		return cmp.Compare(a.Name, b.Name)
	})
	page, next, err := paginate(list.Items, limit, req.Params.Cursor,
		func(md nebulav1alpha1.ModelDeployment) projectKey { return projectKey{Name: md.Name} },
		func(a, b projectKey) int { return cmp.Compare(a.Name, b.Name) },
	)
	if err != nil {
		return ListDeployments400ApplicationProblemPlusJSONResponse{badRequest("invalid cursor")}, nil
	}

	items := make([]Deployment, 0, len(page))
	for _, md := range page {
		items = append(items, deploymentFrom(md, clouds[clusterOf(md)]))
	}

	return ListDeployments200JSONResponse{Items: items, NextCursor: next}, nil
}

// GetDeployment implements [StrictServerInterface].
func (s *Server) GetDeployment(ctx context.Context, req GetDeploymentRequestObject) (GetDeploymentResponseObject, error) {
	var md nebulav1alpha1.ModelDeployment

	if err := s.project(ctx, req.Project); err != nil {
		if errors.Is(err, errProjectNotFound) {
			return GetDeployment404ApplicationProblemPlusJSONResponse{notFound("project " + req.Project)}, nil
		}
		return GetDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	// TODO(you): the cache may not have seen a new deployment yet.
	//   1. Put the key in a variable, and the error of s.reader.Get in err.
	//   2. Only when err is "not found", ask once more with s.direct.Get and put
	//      that error in the SAME err.
	//   3. Then handle err as before.

	key := client.ObjectKey{Namespace: req.Project, Name: req.Name}
	err := s.reader.Get(ctx, key, &md) // 1. ask the cache
	if apierrors.IsNotFound(err) {
		err = s.direct.Get(ctx, key, &md) // 2. not there? ask Kubernetes
	}
	if err != nil { // 3. still an error?
		if apierrors.IsNotFound(err) {
			return GetDeployment404ApplicationProblemPlusJSONResponse{notFound("deployment " + req.Name)}, nil
		}
		return GetDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	clouds, err := s.clouds(ctx)
	if err != nil {
		return GetDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	return GetDeployment200JSONResponse(deploymentFrom(md, clouds[clusterOf(md)])), nil
}
