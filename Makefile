VERSION := $(shell git describe --tags --always --dirty)
LDFLAGS := -X main.version=$(VERSION)
KIND_CLUSTER := nebula
KUBECTL := kubectl --context kind-$(KIND_CLUSTER)

.PHONY: build test lint tidy gen auto-lint kind-up kind-down

build:
	@go build -ldflags "$(LDFLAGS)" -o bin/ ./cmd/...

test:
	@KUBEBUILDER_ASSETS=$$(go tool setup-envtest use -p path) go test -count=1 ./...

lint:
	@go vet ./...
	@go tool staticcheck ./...
	@go tool golangci-lint run

auto-lint:
	@echo "Running golangci-lint in auto-fix mode..."
	@go tool golangci-lint run --fix

tidy:
	@go mod tidy

gen:
	@go generate ./...
	@go tool controller-gen object crd paths=./pkg/... output:crd:dir=config/crd/bases
	@go tool controller-gen rbac:roleName=nebula-api,fileName=api_role.yaml paths=./internal/api/... output:rbac:dir=config/rbac
	@go tool controller-gen rbac:roleName=nebula-controller,fileName=controller_role.yaml paths=./internal/controller/... output:rbac:dir=config/rbac

kind-up:
	@kind get clusters | grep -qx $(KIND_CLUSTER) || kind create cluster --config ./deploy/kind/cluster.yaml --name $(KIND_CLUSTER) 
	
	@helm upgrade --install cilium oci://quay.io/cilium/charts/cilium --version 1.20.5 \
	--kube-context kind-$(KIND_CLUSTER) \
   	--namespace kube-system \
   	--set image.pullPolicy=IfNotPresent \
   	--set ipam.mode=kubernetes \
	--set operator.replicas=1 \
	--wait

	@$(KUBECTL) apply -k config/crd
	@$(KUBECTL) wait --for=condition=Established crd/modeldeployments.nebula.dev crd/clusters.nebula.dev --timeout=60s
	@kubectl kustomize deploy/kind | KO_DOCKER_REPO=kind.local KIND_CLUSTER_NAME=$(KIND_CLUSTER) go tool ko resolve --platform linux/$(shell go env GOARCH) -f - | $(KUBECTL) apply -f -
	@$(KUBECTL) -n nebula-system get secret nebula-postgres >/dev/null 2>&1 || $(KUBECTL) -n nebula-system create secret generic nebula-postgres --from-literal=password="$$(openssl rand -hex 24)"
	@./deploy/kind/token.sh
	
kind-down:
	@kind delete cluster --name $(KIND_CLUSTER)