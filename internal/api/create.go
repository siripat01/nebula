package api

import (
	"context"
	"errors"
	"fmt"
	"math"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/util/validation"
	"sigs.k8s.io/controller-runtime/pkg/client"

	"github.com/siripat01/nebula/internal/placement"
	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
)

// clusterAnnotation records which cluster placement chose.
const clusterAnnotation = "nebula.dev/cluster"

// CreateDeployment implements [StrictServerInterface].
func (s *Server) CreateDeployment(ctx context.Context, req CreateDeploymentRequestObject) (CreateDeploymentResponseObject, error) {
	if err := s.project(ctx, req.Project); err != nil {
		if errors.Is(err, errProjectNotFound) {
			return CreateDeployment404ApplicationProblemPlusJSONResponse{notFound("project " + req.Project)}, nil
		}
		return CreateDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	if err := validateSpec(*req.Body); err != nil {
		return CreateDeployment400ApplicationProblemPlusJSONResponse{badRequest(err.Error())}, nil
	}

	var list nebulav1alpha1.ClusterList
	if err := s.reader.List(ctx, &list); err != nil {
		return CreateDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	placed, err := placement.Place(specFrom(*req.Body), list.Items)
	if errors.Is(err, placement.ErrNoCluster) {
		return CreateDeployment400ApplicationProblemPlusJSONResponse{badRequest(err.Error())}, nil
	}
	if err != nil {
		return nil, err
	}

	if req.Params.DryRun != nil && *req.Params.DryRun {
		// A preview may check the name first, because it creates nothing. The real
		// create below relies on AlreadyExists, which two callers cannot both pass.
		var taken nebulav1alpha1.ModelDeployment
		err := s.reader.Get(ctx, client.ObjectKey{Namespace: req.Project, Name: req.Body.Name}, &taken)
		if err == nil {
			return CreateDeployment409ApplicationProblemPlusJSONResponse{conflict("deployment " + req.Body.Name + " already exists")}, nil
		}
		if !apierrors.IsNotFound(err) {
			return CreateDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
		}
		return CreateDeployment200JSONResponse(placementFrom(placed)), nil
	}

	md := nebulav1alpha1.ModelDeployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:        req.Body.Name,
			Namespace:   req.Project,
			Annotations: map[string]string{clusterAnnotation: placed.Chosen.Cluster},
		},
		Spec: specFrom(*req.Body),
	}

	if err := s.writer.Create(ctx, &md); err != nil {
		if apierrors.IsAlreadyExists(err) {
			return CreateDeployment409ApplicationProblemPlusJSONResponse{conflict("deployment " + md.Name + " already exists")}, nil
		}
		return CreateDeployment503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	return CreateDeployment201JSONResponse(deploymentFrom(md, cloudIn(list.Items, placed.Chosen.Cluster))), nil
}

// cloudIn returns the cloud of the named cluster. It searches the list we
// already have: once the deployment exists, no later step may fail.
func cloudIn(clusters []nebulav1alpha1.Cluster, name string) Cloud {
	for _, c := range clusters {
		if c.Name == name {
			return Cloud(c.Spec.Cloud)
		}
	}
	return ""
}

// validateSpec returns the first problem with a requested deployment, in words
// for the user. The CRD has the same rules, but a dry run never reaches it.
func validateSpec(spec DeploymentSpec) error {
	if !spec.Runtime.Valid() {
		return errors.New("runtime is invalid")
	}

	if !spec.Tier.Valid() {
		return errors.New("tier is invalid")
	}
	if spec.Replicas.Min < 0 {
		return errors.New("replicas.min must be at least 0")
	}

	if spec.Replicas.Max < 1 {
		return errors.New("replicas.max must be at least 1")
	}
	if spec.Replicas.Max < spec.Replicas.Min {
		return errors.New("replicas.max must be at least replicas.min")
	}
	if problems := validation.IsDNS1123Label(spec.Name); len(problems) > 0 {
		return fmt.Errorf("name %q is not valid: %s", spec.Name, problems[0])
	}
	if spec.Model == "" {
		return errors.New("model is required")
	}
	if spec.Replicas.Max > math.MaxInt32 {
		return errors.New("replicas.max is too large")
	}

	if spec.Pool == "" {
		return errors.New("pool name is empty")
	}

	if spec.Slo.TtftP95Ms < 1 {
		return errors.New("slo.ttftP95Ms must be at least 1")
	}

	return nil
}

// specFrom maps a valid API spec to the resource's spec.
func specFrom(spec DeploymentSpec) nebulav1alpha1.ModelDeploymentSpec {
	return nebulav1alpha1.ModelDeploymentSpec{
		Model:   spec.Model,
		Runtime: string(spec.Runtime),
		Tier:    string(spec.Tier),
		Pool:    spec.Pool,
		Replicas: nebulav1alpha1.ReplicaRange{
			Min: int32(spec.Replicas.Min),
			Max: int32(spec.Replicas.Max),
		},
		SLO: nebulav1alpha1.SLO{TTFTP95Ms: int32(spec.Slo.TtftP95Ms)},
	}
}

// placementFrom maps a placement to the API's Placement.
func placementFrom(p placement.Placement) Placement {
	out := Placement{
		Chosen: PlacementChoice{
			Cluster:    p.Chosen.Cluster,
			Pool:       p.Chosen.Pool,
			UsdPerHour: float32(p.Chosen.UsdPerHour),
			Reason:     fmt.Sprintf("Cheapest cluster that offers %s", p.Chosen.Pool),
		},
		Candidates: make([]PlacementCandidate, 0, len(p.Candidates)),
	}
	for _, c := range p.Candidates {
		out.Candidates = append(out.Candidates, PlacementCandidate{
			Cluster:    c.Cluster,
			Pool:       c.Pool,
			UsdPerHour: float32(c.UsdPerHour),
			// The mock's formula: cheaper is closer to 1.
			Score: float32(1 / (1 + c.UsdPerHour)),
			// WaitSeconds stays 0: a queue length is not a time. Work item 0006 estimates it.
		})
	}
	return out
}
