#!/usr/bin/env bash
# Checks the Postgres that nebula-api will use on the kind cluster:
# a single-replica StatefulSet with a PVC, its password in a generated Secret,
# reachable only inside the cluster, and data that survives a pod restart.
# Exit 1 on any mismatch.
#
# Usage: deploy/kind/postgres_check.sh        (needs `make kind-up` first)
# The restart test deletes the Postgres pod once; the StatefulSet recreates it.
set -euo pipefail

CONTEXT="${KUBE_CONTEXT:-kind-nebula}"
NS="${POSTGRES_NAMESPACE:-nebula-system}"
NAME="nebula-postgres"
K=(kubectl --context "$CONTEXT" -n "$NS")

failures=0

# check <description> <want> <got>
check() {
  local mark="ok  "
  if [[ "$3" != "$2" ]]; then mark="FAIL"; failures=$((failures + 1)); fi
  printf '%s  %-48s want %-14s got %s\n' "$mark" "$1" "$2" "${3:-<empty>}"
}
yesno() { if "$@"; then echo yes; else echo no; fi; }

if ! "${K[@]}" get statefulset "$NAME" >/dev/null 2>&1; then
  echo "StatefulSet $NS/$NAME not found on context $CONTEXT. Run make kind-up first." >&2
  exit 1
fi
"${K[@]}" rollout status "statefulset/$NAME" --timeout=120s >/dev/null || true

sts() { "${K[@]}" get statefulset "$NAME" -o jsonpath="$1"; }
c='{.spec.template.spec.containers[0]'

# Running, one replica: Postgres does not share a data directory between pods.
check "statefulset ready replicas"             "1" "$(sts '{.status.readyReplicas}')"

# Image: a fixed version. "latest" or no tag can jump a major version on a restart,
# and a new major version cannot open the old data directory.
image="$(sts "$c.image}")"
tag="${image##*:}"
check "image has a fixed version tag"          "yes" "$(yesno test "$image" != "$tag" -a "$tag" != latest)"

# Storage: a claim per pod, so the data outlives the pod.
check "volumeClaimTemplates storage request"   "yes" "$(yesno test -n "$(sts '{.spec.volumeClaimTemplates[0].spec.resources.requests.storage}')")"
check "PVC bound"                              "Bound" "$("${K[@]}" get pvc -l app="$NAME" -o jsonpath='{.items[0].status.phase}' 2>/dev/null || true)"

# Password: read from the Secret, never written in the manifest.
check "POSTGRES_PASSWORD from secret"          "$NAME" "$(sts "$c.env[?(@.name==\"POSTGRES_PASSWORD\")].valueFrom.secretKeyRef.name}")"
check "POSTGRES_PASSWORD has no literal value" "" "$(sts "$c.env[?(@.name==\"POSTGRES_PASSWORD\")].value}")"
password="$("${K[@]}" get secret "$NAME" -o jsonpath='{.data.password}' 2>/dev/null | base64 -d || true)"
check "secret password is 32+ characters"      "yes" "$(yesno test "${#password}" -ge 32)"
check "password does not appear in the repo"   "no" "$(yesno test -n "$password" -a -n "$(git -C "$(dirname "$0")" grep -lF -- "$password" 2>/dev/null)")"

# Kubernetes knows when it can take connections.
check "readinessProbe runs pg_isready"         "pg_isready" "$(sts "$c.readinessProbe.exec.command[0]}")"
check "memory limit set"                       "yes" "$(yesno test -n "$(sts "$c.resources.limits.memory}")")"

# Network: reachable inside the cluster only. The laptop has no reason to talk to it.
svc() { "${K[@]}" get service "$NAME" -o jsonpath="$1" 2>/dev/null || true; }
check "service port"                           "5432" "$(svc '{.spec.ports[0].port}')"
check "service is not NodePort"                "yes" "$(yesno test "$(svc '{.spec.type}')" != NodePort)"

# It works: log in over TCP with the Secret's password, as the API will.
psql() {
  "${K[@]}" exec "$NAME-0" -- env PGPASSWORD="$password" \
    psql -h 127.0.0.1 -U nebula -d nebula -tAc "$1" 2>/dev/null || true
}
check "login as nebula with the secret"        "1" "$(psql 'select 1')"

# It persists: write a row, delete the pod, read the row from the new pod.
marker="check-$(date +%s)"
psql "create table if not exists persist_check(v text); insert into persist_check values ('$marker')" >/dev/null
"${K[@]}" delete pod "$NAME-0" --wait=true >/dev/null
"${K[@]}" wait --for=condition=Ready "pod/$NAME-0" --timeout=120s >/dev/null 2>&1 || true
check "row survives a pod restart"             "$marker" "$(psql "select v from persist_check where v = '$marker'")"
psql "drop table if exists persist_check" >/dev/null

if (( failures > 0 )); then
  echo "$failures Postgres check(s) failed." >&2
  exit 1
fi
echo "All Postgres checks passed."
