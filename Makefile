VERSION := $(shell git describe --tags --always --dirty)
LDFLAGS := -X main.version=$(VERSION)

.PHONY: build test lint tidy gen

build:
	go build -ldflags "$(LDFLAGS)" -o bin/ ./cmd/...

test:
	go test -v ./... -coverprofile=coverage.out

lint:
	go vet ./...
	go tool staticcheck ./...
	go tool golangci-lint run

tidy:
	go mod tidy

gen:
	go generate ./...
