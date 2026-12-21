package api

import (
	"cmp"
	"context"
	"errors"
	"slices"
	"strconv"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors" // Kubernetes': apierrors.IsNotFound
	"sigs.k8s.io/controller-runtime/pkg/client"
)

const (
	projectLabel     = "nebula.dev/project"
	budgetAnnotation = "nebula.dev/monthly-budget-usd"
)

var errProjectNotFound = errors.New("project not found")

type projectKey struct {
	Name string `json:"n"`
}

func projectFrom(ns corev1.Namespace) Project {
	var p Project
	var budget float64
	var err error
	if budget, err = strconv.ParseFloat(ns.Annotations[budgetAnnotation], 32); err != nil {
		p = Project{MonthlyBudgetUsd: 0, Name: ns.Name}
		return p
	}

	p = Project{MonthlyBudgetUsd: float32(budget), Name: ns.Name}

	return p
}

// ListProjects implements [StrictServerInterface].
func (s *Server) ListProjects(ctx context.Context, req ListProjectsRequestObject) (ListProjectsResponseObject, error) {
	var limit int
	var err error
	if limit, err = pageLimit(req.Params.Limit); err != nil {
		return ListProjects400ApplicationProblemPlusJSONResponse{badRequest(err.Error())}, nil
	}

	var list corev1.NamespaceList
	if err := s.reader.List(ctx, &list, client.HasLabels{projectLabel}); err != nil {
		return ListProjects503ApplicationProblemPlusJSONResponse{unavailable()}, nil
	}

	slices.SortFunc(list.Items, func(a, b corev1.Namespace) int {
		return cmp.Compare(a.Name, b.Name)
	})

	page, next, err := paginate(list.Items, limit, req.Params.Cursor,
		func(ns corev1.Namespace) projectKey { return projectKey{Name: ns.Name} },
		func(a, b projectKey) int { return cmp.Compare(a.Name, b.Name) },
	)
	if err != nil {
		return ListProjects400ApplicationProblemPlusJSONResponse{badRequest("invalid cursor")}, nil
	}

	items := make([]Project, 0, len(page))
	for _, ns := range page {
		items = append(items, projectFrom(ns))
	}

	return ListProjects200JSONResponse{Items: items, NextCursor: next}, nil
}

func (s *Server) project(ctx context.Context, name string) error {
	var ns corev1.Namespace

	if err := s.reader.Get(ctx, client.ObjectKey{Name: name}, &ns); err != nil {
		if apierrors.IsNotFound(err) {
			return errProjectNotFound
		}
		return err
	}

	_, ok := ns.Labels[projectLabel]

	if !ok {
		return errProjectNotFound
	}

	// TODO: s.reader.Get the namespace (cluster-scoped: only Name in the key)
	// TODO: if the error is IsNotFound → return errProjectNotFound
	// TODO: any other error → return it (ListDeployments turns it into 503)
	// TODO: if the label projectLabel is missing → return errProjectNotFound
	return nil
}
