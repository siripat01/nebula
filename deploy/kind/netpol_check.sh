#!/usr/bin/env bash
# Checks that NetworkPolicy is enforced on the kind cluster (Cilium, not kindnet)
# and that Nebula's policies allow exactly what spec.md asks:
#   - only nebula-api pods reach model-server pods (label nebula.dev/role=model-server, port 8000)
#   - only nebula-api pods reach Postgres (port 5432)
# It starts short-lived test pods (agnhost), probes TCP connections between them,
# and deletes them on exit. Exit 1 on any mismatch.
#
# Usage: deploy/kind/netpol_check.sh        (needs `make kind-up` first)
set -euo pipefail

CONTEXT="${KUBE_CONTEXT:-kind-nebula}"
K=(kubectl --context "$CONTEXT")
IMAGE="registry.k8s.io/e2e-test-images/agnhost:2.53"
SYSTEM_NS="nebula-system"
PROJECT_NS="support-assistant"
OTHER_NS="research-sandbox"
URL="${NEBULA_API_URL:-http://127.0.0.1:19080}"

failures=0

# check <description> <want> <got>
check() {
  local mark="ok  "
  if [[ "$3" != "$2" ]]; then mark="FAIL"; failures=$((failures + 1)); fi
  printf '%s  %-62s want %-9s got %s\n' "$mark" "$1" "$2" "${3:-<empty>}"
}

cleanup() {
  for ns in "$SYSTEM_NS" "$PROJECT_NS" "$OTHER_NS"; do
    "${K[@]}" -n "$ns" delete pod -l nebula.dev/netpol-check=true --wait=false >/dev/null 2>&1 || true
  done
}
trap cleanup EXIT

# --- The CNI -------------------------------------------------------------------
ds() { "${K[@]}" -n kube-system get daemonset "$1" -o jsonpath="$2" 2>/dev/null || true; }
check "kindnet is not installed (default CNI disabled)" "absent" "$([[ -z "$(ds kindnet '{.metadata.name}')" ]] && echo absent || echo present)"
desired="$(ds cilium '{.status.desiredNumberScheduled}')"
check "cilium agents ready on every node" "yes" "$([[ -n "$desired" && "$desired" -ge 1 && "$(ds cilium '{.status.numberReady}')" == "$desired" ]] && echo yes || echo no)"

# --- Test pods -------------------------------------------------------------------
# pod <namespace> <name> <labels as k: v, ...> <args...>
# Restricted-compliant, because every Nebula namespace enforces Pod Security "restricted".
# A readiness probe on a closed port keeps the pod out of every Service's endpoints,
# so a test pod labelled app=nebula-api never receives the real API's traffic.
pod() {
  local ns="$1" name="$2" labels="$3"; shift 3
  local args; args="$(printf '"%s",' "$@")"; args="[${args%,}]"
  "${K[@]}" -n "$ns" apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: $name
  labels: {nebula.dev/netpol-check: "true", $labels}
spec:
  automountServiceAccountToken: false
  securityContext: {runAsNonRoot: true, runAsUser: 65534, seccompProfile: {type: RuntimeDefault}}
  containers:
    - name: agnhost
      image: $IMAGE
      args: $args
      securityContext: {allowPrivilegeEscalation: false, capabilities: {drop: [ALL]}}
      readinessProbe: {tcpSocket: {port: 1}, periodSeconds: 60}
EOF
}
running() { "${K[@]}" -n "$1" wait --for=jsonpath='{.status.phase}'=Running "pod/$2" --timeout=120s >/dev/null; }
ip() { "${K[@]}" -n "$1" get "pod/$2" -o jsonpath='{.status.podIP}'; }

pod "$PROJECT_NS" netpol-model      "nebula.dev/role: model-server" netexec --http-port=8000
pod "$SYSTEM_NS"  netpol-api        "app: nebula-api"               pause
pod "$SYSTEM_NS"  netpol-other      "app: netpol-other"             pause
pod "$PROJECT_NS" netpol-neighbour  "app: netpol-neighbour"         pause
pod "$OTHER_NS"   netpol-impostor   "app: nebula-api"               pause
for p in "$PROJECT_NS netpol-model" "$SYSTEM_NS netpol-api" "$SYSTEM_NS netpol-other" \
         "$PROJECT_NS netpol-neighbour" "$OTHER_NS netpol-impostor"; do
  running $p
done

MODEL="$(ip "$PROJECT_NS" netpol-model):8000"
PG_IP="$("${K[@]}" -n "$SYSTEM_NS" get pod -l app=nebula-postgres -o jsonpath='{.items[0].status.podIP}' 2>/dev/null || true)"
POSTGRES="${PG_IP:-missing}:5432"

# probe <namespace> <client pod> <ip:port> -> reachable | blocked
# A new pod can take a moment to get its policy identity, so "reachable" gets retries.
probe() {
  local i
  for i in 1 2 3 4 5; do
    if "${K[@]}" -n "$1" exec "$2" -- /agnhost connect "$3" --timeout=2s >/dev/null 2>&1; then
      echo reachable; return
    fi
    sleep 1
  done
  echo blocked
}

# --- Who may reach a model server -----------------------------------------------
# The allowed path goes first: if it fails, every "blocked" below proves nothing.
check "nebula-api pod            -> model server :8000" "reachable" "$(probe "$SYSTEM_NS" netpol-api "$MODEL")"
check "other pod in nebula-system -> model server :8000" "blocked" "$(probe "$SYSTEM_NS" netpol-other "$MODEL")"
check "other pod in the project   -> model server :8000" "blocked" "$(probe "$PROJECT_NS" netpol-neighbour "$MODEL")"
check "app=nebula-api in another namespace -> model server" "blocked" "$(probe "$OTHER_NS" netpol-impostor "$MODEL")"

# --- Who may reach Postgres -------------------------------------------------------
check "nebula-api pod            -> postgres :5432" "reachable" "$(probe "$SYSTEM_NS" netpol-api "$POSTGRES")"
check "other pod in nebula-system -> postgres :5432" "blocked" "$(probe "$SYSTEM_NS" netpol-other "$POSTGRES")"
check "app=nebula-api in another namespace -> postgres" "blocked" "$(probe "$OTHER_NS" netpol-impostor "$POSTGRES")"

# --- Nothing else broke -------------------------------------------------------------
check "GET $URL/healthz still answers" "200" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$URL/healthz" || true)"

if (( failures > 0 )); then
  echo "$failures NetworkPolicy check(s) failed." >&2
  exit 1
fi
echo "All NetworkPolicy checks passed."
