VERSION := $(shell git describe --tags --always --dirty)
LDFLAGS := -X main.version=$(VERSION)

.PHONY: build test lint tidy gen auto-lint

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
