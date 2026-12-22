#!/usr/bin/env bash
# Checks that nebula-controller does its job on the kind cluster: it runs
# ModelDeployments, repairs what someone deletes, rolls out edits, cleans up,
# and sends the Cluster's heartbeat. It creates one ModelDeployment of its own
# and deletes it on exit. Exit 1 on any mismatch. Takes about a minute.
#
# Usage: deploy/kind/controller_check.sh        (needs `make kind-up` first)
set -euo pipefail

CONTEXT="${KUBE_CONTEXT:-kind-nebula}"
URL="${NEBULA_API_URL:-http://127.0.0.1:19080}"
NS="support-assistant"
NAME="controller-check"
K=(kubectl --context "$CONTEXT")

failures=0
forward=""

# check <description> <want> <got>
check() {
  local mark="ok  "
  if [[ "$3" != "$2" ]]; then mark="FAIL"; failures=$((failures + 1)); fi
  printf '%s  %-52s want %-8s got %s\n' "$mark" "$1" "$2" "${3:-<empty>}"
}

# within <seconds> <command...> -> yes | no
within() {
  local deadline=$((SECONDS + $1)); shift
  while ((SECONDS < deadline)); do
    if "$@" >/dev/null 2>&1; then echo yes; return; fi
    sleep 1
  done
  echo no
}

cleanup() {
  if [[ -n "$forward" ]]; then kill "$forward" 2>/dev/null || true; fi
  "${K[@]}" -n "$NS" delete modeldeployment "$NAME" --ignore-not-found --wait=false >/dev/null 2>&1 || true
}
trap cleanup EXIT

if ! "${K[@]}" -n nebula-system get deployment nebula-controller >/dev/null 2>&1; then
  echo "Deployment nebula-system/nebula-controller not found on context $CONTEXT. Run make kind-up first." >&2
  exit 1
fi
"${K[@]}" -n nebula-system rollout status deployment/nebula-controller --timeout=90s >/dev/null || true
check "controller is available" "1" "$("${K[@]}" -n nebula-system get deployment nebula-controller -o jsonpath='{.status.availableReplicas}')"

ready() { [[ "$("${K[@]}" -n "$1" get modeldeployment "$2" -o jsonpath='{.status.phase}/{.status.observedGeneration}')" == "Ready/$("${K[@]}" -n "$1" get modeldeployment "$2" -o jsonpath='{.metadata.generation}')" ]]; }
check "seed support-chat becomes Ready"    "yes" "$(within 60 ready support-assistant support-chat)"
check "seed paper-summaries becomes Ready" "yes" "$(within 60 ready research-sandbox paper-summaries)"

# --- A new ModelDeployment runs, and answers a chat --------------------------------
"${K[@]}" apply -f - >/dev/null <<YAML
apiVersion: nebula.dev/v1alpha1
kind: ModelDeployment
metadata: {name: $NAME, namespace: $NS}
spec:
  model: check-one
  runtime: vllm
  tier: batch
  pool: cpu-local
  replicas: {min: 1, max: 1}
  slo: {ttftP95Ms: 800}
YAML
check "a new ModelDeployment becomes Ready" "yes" "$(within 60 ready "$NS" "$NAME")"

port="$((20000 + RANDOM % 10000))"
"${K[@]}" -n "$NS" port-forward "service/$NAME" "$port:80" >/dev/null 2>&1 &
forward=$!
check "its Service reaches the model server" "yes" "$(within 15 curl -sf --max-time 2 "http://127.0.0.1:$port/health")"
chat="$(curl -s --max-time 20 "http://127.0.0.1:$port/v1/chat/completions" -H 'Content-Type: application/json' \
  -d '{"model":"check-one","stream":true,"messages":[{"role":"user","content":"hi"}]}' || true)"
check "it streams a chat to the end" "yes" "$([[ "$chat" == *'"model":"check-one"'* && "$chat" == *'data: [DONE]'* ]] && echo yes || echo no)"
kill "$forward" 2>/dev/null || true
wait "$forward" 2>/dev/null || true
forward=""

# --- It repairs, rolls out and cleans up ---------------------------------------------
uid() { "${K[@]}" -n "$NS" get "$1" "$NAME" -o jsonpath='{.metadata.uid}' 2>/dev/null; }
replaced() { local now; now="$(uid "$1")"; [[ -n "$now" && "$now" != "$2" ]]; }
for kind in deployment service; do
  old="$(uid "$kind")"
  "${K[@]}" -n "$NS" delete "$kind" "$NAME" >/dev/null
  check "a deleted $kind comes back" "yes" "$(within 20 replaced "$kind" "$old")"
done
check "and it is Ready again" "yes" "$(within 60 ready "$NS" "$NAME")"

"${K[@]}" -n "$NS" patch modeldeployment "$NAME" --type=merge -p '{"spec":{"model":"check-two"}}' >/dev/null
check "an edited model rolls out" "yes" "$(within 60 ready "$NS" "$NAME")"
check "the Deployment runs the new model" "yes" \
  "$([[ "$("${K[@]}" -n "$NS" get deployment "$NAME" -o jsonpath='{.spec.template.spec.containers[0].args}')" == *--model=check-two* ]] && echo yes || echo no)"

"${K[@]}" -n "$NS" delete modeldeployment "$NAME" >/dev/null
gone() { [[ -z "$("${K[@]}" -n "$NS" get deployments,services,pods -l "nebula.dev/deployment=$NAME" -o name)" ]]; }
check "deleting it removes everything it made" "yes" "$(within 60 gone)"

# --- The heartbeat ------------------------------------------------------------------------
seen() { "${K[@]}" get clusters.nebula.dev kind-local -o jsonpath='{.status.lastSeen}'; }
before="$(seen)"
advanced() { [[ "$(seen)" != "$before" ]]; }
check "lastSeen advances" "yes" "$(within 40 advanced)"
check "GET /api/v1/clusters says connected" "yes" \
  "$([[ "$(curl -s --max-time 3 "$URL/api/v1/clusters")" == *'"connected":true'* ]] && echo yes || echo no)"

if ((failures > 0)); then
  echo "$failures controller check(s) failed." >&2
  exit 1
fi
echo "All controller checks passed."
