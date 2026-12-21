
#!/usr/bin/env bash
# Checks that nebula-api runs on the kind cluster the way spec.md asks:
# built by ko, pinned by digest, locked down, reachable on 127.0.0.1:19080.
# Exit 1 on any mismatch.
#
# Usage: deploy/kind/api_check.sh        (needs `make kind-up` first)
set -euo pipefail

CONTEXT="${KUBE_CONTEXT:-kind-nebula}"
NS="nebula-system"
URL="${NEBULA_API_URL:-http://127.0.0.1:19080}"
K=(kubectl --context "$CONTEXT" -n "$NS")

failures=0

# check <description> <want> <got>
check() {
  local mark="ok  "
  if [[ "$3" != "$2" ]]; then mark="FAIL"; failures=$((failures + 1)); fi
  printf '%s  %-48s want %-14s got %s\n' "$mark" "$1" "$2" "${3:-<empty>}"
}

if ! "${K[@]}" get deployment nebula-api >/dev/null 2>&1; then
  echo "Deployment $NS/nebula-api not found on context $CONTEXT. Run make kind-up first." >&2
  exit 1
fi
"${K[@]}" rollout status deployment/nebula-api --timeout=90s >/dev/null || true

dep() { "${K[@]}" get deployment nebula-api -o jsonpath="$1"; }
c='{.spec.template.spec.containers[0]'

# Running.
check "available replicas"                     "1"        "$(dep '{.status.availableReplicas}')"

# Identity: the API's own ServiceAccount, not default.
check "serviceAccountName"                     "nebula-api" "$(dep '{.spec.template.spec.serviceAccountName}')"

# Image: ko builds it and pins it by digest, so the cluster runs exactly what was built.
# A registry gives name@sha256:<digest>; kind.local gives name:<digest> (64 hex chars).
image="$(dep "$c.image}")"
pinned=no
if [[ "$image" == *@sha256:* || "$image" =~ :[0-9a-f]{64}$ ]]; then pinned=yes; fi
check "image pinned by digest"                 "yes" "$pinned"
# Always would make the node pull from kind.local, a registry that does not exist.
check "imagePullPolicy"                        "IfNotPresent" "$(dep "$c.imagePullPolicy}")"

# Locked down.
check "runAsNonRoot"                           "true"  "$(dep '{.spec.template.spec.securityContext.runAsNonRoot}')"
check "readOnlyRootFilesystem"                 "true"  "$(dep "$c.securityContext.readOnlyRootFilesystem}")"
check "allowPrivilegeEscalation"               "false" "$(dep "$c.securityContext.allowPrivilegeEscalation}")"
check "capabilities drop"                      "ALL"   "$(dep "$c.securityContext.capabilities.drop[*]}")"
check "seccompProfile"                         "RuntimeDefault" "$(dep '{.spec.template.spec.securityContext.seccompProfile.type}')"
check "automountServiceAccountToken"           "true"  "$(dep '{.spec.template.spec.automountServiceAccountToken}')"

# Kubernetes knows when it is alive and when it can take traffic.
check "livenessProbe path"                     "/healthz" "$(dep "$c.livenessProbe.httpGet.path}")"
check "readinessProbe path"                    "/readyz"  "$(dep "$c.readinessProbe.httpGet.path}")"

# A noisy neighbour cannot starve the node.
check "memory limit set"                       "yes" "$([[ -n "$(dep "$c.resources.limits.memory}")" ]] && echo yes || echo no)"
check "cpu request set"                        "yes" "$([[ -n "$(dep "$c.resources.requests.cpu}")" ]] && echo yes || echo no)"

# Reachable from the laptop: NodePort 30080, which kind maps to 127.0.0.1:19080.
svc() { "${K[@]}" get service nebula-api -o jsonpath="$1" 2>/dev/null || true; }
check "service type"                           "NodePort" "$(svc '{.spec.type}')"
check "service nodePort"                       "30080"    "$(svc '{.spec.ports[0].nodePort}')"

http() { curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$URL$1" || true; }
check "GET $URL/healthz"                       "200" "$(http /healthz)"
check "GET $URL/readyz"                        "200" "$(http /readyz)"

# Reads come from the cache: these answer only if the cache synced and the
# ServiceAccount may list and watch what the API reads.
check "GET /api/v1/projects"                   "200" "$(http /api/v1/projects)"
check "GET /api/v1/clusters"                   "200" "$(http /api/v1/clusters)"
# Tenancy on a real cluster: kube-system exists but is not a project.
check "GET .../kube-system/deployments"        "404" "$(http /api/v1/projects/kube-system/deployments)"

if (( failures > 0 )); then
  echo "$failures API check(s) failed." >&2
  exit 1
fi
echo "All API checks passed."
