#!/usr/bin/env bash
# Checks the dev token: one random value kept in two places that always agree,
# the Secret nebula-system/nebula-api-token (key "token") for the API,
# and .nebula/token (git-ignored, mode 600) for curl and the console.
# The Secret is the source of truth: a new cluster gets a new token.
# Exit 1 on any mismatch.
#
# Usage: deploy/kind/token_check.sh        (needs `make kind-up` first)
# It runs deploy/kind/token.sh several times, deletes the local file once and the
# Secret once, and leaves a fresh token that both places agree on.
set -euo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$ROOT"
CONTEXT="${KUBE_CONTEXT:-kind-nebula}"
NS="nebula-system"
NAME="nebula-api-token"
FILE=".nebula/token"
SCRIPT="${TOKEN_SCRIPT:-deploy/kind/token.sh}"
K=(kubectl --context "$CONTEXT" -n "$NS")

failures=0

# check <description> <want> <got>
check() {
  local mark="ok  "
  if [[ "$3" != "$2" ]]; then mark="FAIL"; failures=$((failures + 1)); fi
  printf '%s  %-52s want %-6s got %s\n' "$mark" "$1" "$2" "${3:-<empty>}"
}
yesno() { if "$@"; then echo yes; else echo no; fi; }
secret() { "${K[@]}" get secret "$NAME" -o jsonpath='{.data.token}' 2>/dev/null | base64 -d 2>/dev/null || true; }
file() { cat "$FILE" 2>/dev/null | tr -d '\n' || true; }
mode() { stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1" 2>/dev/null || true; }

if [[ ! -x "$SCRIPT" ]]; then
  echo "$SCRIPT not found or not executable." >&2
  exit 1
fi
if ! kubectl --context "$CONTEXT" get namespace "$NS" >/dev/null 2>&1; then
  echo "Namespace $NS not found on context $CONTEXT. Run make kind-up first." >&2
  exit 1
fi

# Wired into kind-up, so a fresh cluster always has a token.
check "make kind-up runs $SCRIPT" "yes" "$(yesno grep -q "$(basename "$SCRIPT")" <(make -n kind-up 2>/dev/null))"

# Never committed.
check "$FILE is git-ignored" "yes" "$(yesno git check-ignore -q "$FILE")"
check "nothing under .nebula/ is tracked" "yes" "$(yesno test -z "$(git ls-files .nebula)")"

# 1. A normal run: both exist, agree, are long enough, and the file is private.
out="$("$SCRIPT" 2>&1)"
t1="$(secret)"
check "secret has a token of 32+ characters" "yes" "$(yesno test "${#t1}" -ge 32)"
check "file matches secret" "yes" "$(yesno test -n "$t1" -a "$(file)" = "$t1")"
check "file mode is 600 (only you can read it)" "600" "$(mode "$FILE")"
check "script output does not print the token" "yes" "$(yesno test -n "$t1" -a "${out/$t1/}" = "$out")"

# 2. Run again: nothing changes.
"$SCRIPT" >/dev/null 2>&1
check "second run keeps the same token" "yes" "$(yesno test -n "$t1" -a "$(secret)" = "$t1" -a "$(file)" = "$t1")"

# 3. Lost the file (fresh clone, rm -rf .nebula): it comes back from the Secret.
rm -rf .nebula
"$SCRIPT" >/dev/null 2>&1
check "deleted file is restored with the same token" "yes" "$(yesno test -n "$t1" -a "$(file)" = "$t1")"
check "restored file mode is 600" "600" "$(mode "$FILE")"

# 4. New cluster (Secret gone, old file left behind): new token, file follows.
"${K[@]}" delete secret "$NAME" >/dev/null 2>&1 || true
"$SCRIPT" >/dev/null 2>&1
t2="$(secret)"
check "missing secret gets a new token" "yes" "$(yesno test "${#t2}" -ge 32 -a "$t2" != "$t1")"
check "stale file is replaced to match" "yes" "$(yesno test -n "$t2" -a "$(file)" = "$t2")"

if (( failures > 0 )); then
  echo "$failures token check(s) failed." >&2
  exit 1
fi
echo "All token checks passed."
