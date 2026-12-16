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

kind-up:
	@kind get clusters | grep -qx $(KIND_CLUSTER) || kind create cluster --config ./deploy/kind/cluster.yaml --name $(KIND_CLUSTER) 
	@$(KUBECTL)  apply -k config/crd
	@$(KUBECTL) wait --for=condition=Established crd/modeldeployments.nebula.dev crd/clusters.nebula.dev --timeout=60s
	@$(KUBECTL) apply -k deploy/kind

kind-down:
	@kind delete cluster --name $(KIND_CLUSTER)