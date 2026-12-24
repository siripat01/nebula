#!/usr/bin/env bash
# Checks least privilege for Nebula's two ServiceAccounts on the kind cluster.
# Each row asks the API server "can this account do this?" and compares the answer
# with what spec.md (Non-functional, Security) allows. Exit 1 on any mismatch.
#
# Usage: deploy/kind/rbac_check.sh        (needs `make kind-up` first)
set -euo pipefail

CONTEXT="${KUBE_CONTEXT:-kind-nebula}"
SYSTEM_NS="nebula-system"
PROJECT_NS="support-assistant"
API="system:serviceaccount:${SYSTEM_NS}:nebula-api"
CONTROLLER="system:serviceaccount:${SYSTEM_NS}:nebula-controller"

failures=0

# A missing cluster or account answers "no" to everything, which would pass every
# "no" row. Make sure both accounts exist before trusting any answer.
for sa in nebula-api nebula-controller; do
  if ! kubectl --context "$CONTEXT" -n "$SYSTEM_NS" get serviceaccount "$sa" >/dev/null 2>&1; then
    echo "ServiceAccount $SYSTEM_NS/$sa not found on context $CONTEXT. Run make kind-up first." >&2
    exit 1
  fi
done

# check <yes|no> <account> <namespace or -> <verb> <resource>
check() {
  local want="$1" who="$2" ns="$3" verb="$4" resource="$5"
  # can-i reads "res/x" as a resource named x, so a subresource needs its own flag.
  local args=(--context "$CONTEXT" auth can-i "$verb" "${resource%%/*}" --as "$who")
  if [[ "$resource" == */* ]]; then args+=(--subresource "${resource#*/}"); fi
  if [[ "$ns" == "-" ]]; then args+=(--all-namespaces); else args+=(-n "$ns"); fi

  local got
  if kubectl "${args[@]}" >/dev/null 2>&1; then got=yes; else got=no; fi

  local mark="ok  "
  if [[ "$got" != "$want" ]]; then mark="FAIL"; failures=$((failures + 1)); fi
  printf '%s  %-17s %-3s %-6s %-35s in %s\n' "$mark" "${who##*:}" "$want" "$verb" "$resource" "$ns"
}

# The API reads namespaces, reads and creates ModelDeployments, and reads Clusters.
check yes "$API" -           list   namespaces
check yes "$API" -           watch  namespaces
check yes "$API" "$PROJECT_NS" get    modeldeployments.nebula.dev
check yes "$API" "$PROJECT_NS" list   modeldeployments.nebula.dev
check yes "$API" "$PROJECT_NS" watch  modeldeployments.nebula.dev
check yes "$API" "$PROJECT_NS" create modeldeployments.nebula.dev
check yes "$API" -           list   clusters.nebula.dev
check yes "$API" -           watch  clusters.nebula.dev
# ... and nothing else.
check no  "$API" "$PROJECT_NS" update modeldeployments.nebula.dev
check no  "$API" "$PROJECT_NS" delete modeldeployments.nebula.dev
check no  "$API" "$PROJECT_NS" update modeldeployments.nebula.dev/status
check no  "$API" -           create clusters.nebula.dev
check no  "$API" -           create namespaces
check no  "$API" "$PROJECT_NS" get    pods
check no  "$API" "$PROJECT_NS" create pods
check no  "$API" "$PROJECT_NS" create deployments.apps
check no  "$API" "$PROJECT_NS" get    secrets
check no  "$API" "$SYSTEM_NS"  get    secrets

# The controller turns ModelDeployments into Deployments and Services and reports status.
check yes "$CONTROLLER" -           list   modeldeployments.nebula.dev
check yes "$CONTROLLER" -           watch  modeldeployments.nebula.dev
check yes "$CONTROLLER" "$PROJECT_NS" update modeldeployments.nebula.dev/status
check yes "$CONTROLLER" "$PROJECT_NS" create deployments.apps
check yes "$CONTROLLER" "$PROJECT_NS" update deployments.apps
check yes "$CONTROLLER" "$PROJECT_NS" create services
check yes "$CONTROLLER" -           list   pods
check yes "$CONTROLLER" -           watch  pods
check yes "$CONTROLLER" -           list   clusters.nebula.dev
check yes "$CONTROLLER" -           update clusters.nebula.dev/status
check yes "$CONTROLLER" "$SYSTEM_NS"  create leases.coordination.k8s.io
# ... and never reads Secrets or changes what users asked for.
check no  "$CONTROLLER" "$PROJECT_NS" get    secrets
check no  "$CONTROLLER" "$SYSTEM_NS"  get    secrets
check no  "$CONTROLLER" -           list   secrets
check no  "$CONTROLLER" "$PROJECT_NS" create modeldeployments.nebula.dev
check no  "$CONTROLLER" "$PROJECT_NS" update modeldeployments.nebula.dev
check no  "$CONTROLLER" "$PROJECT_NS" create pods
check no  "$CONTROLLER" -           create namespaces

echo
if ((failures > 0)); then
  echo "$failures RBAC check(s) failed"
  exit 1
fi
echo "All RBAC checks passed"
