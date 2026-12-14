#!/usr/bin/env bash
# Read-only: is the instance this skill started worth driving? Exit 0 when yes.
set -uo pipefail
# shellcheck source=http.sh
. "$(dirname "$0")/http.sh"
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
MOCK_PORT="${VERIFY_MOCK_PORT:-4410}"
WEB_PORT="${VERIFY_WEB_PORT:-5410}"
RUN_DIR="$ROOT/.verify-run"
fail=0
check() { if eval "$2" >/dev/null 2>&1; then echo "ok    $1"; else echo "FAIL  $1"; fail=1; fi; }

check "a verify run was started by up.sh" "[ -f '$RUN_DIR/pids' ]"
if [ -f "$RUN_DIR/pids" ]; then
  while read -r pid; do check "process group $pid is alive" "kill -0 -- -$pid || kill -0 $pid"; done <"$RUN_DIR/pids"
  echo "scenario: $(cat "$RUN_DIR/scenario" 2>/dev/null)"
fi
# Under `errors` every API route answers 503 problem+json. That is the healthy state for that scenario.
if [ "$(cat "$RUN_DIR/scenario" 2>/dev/null)" = "errors" ]; then
  check "mock answers on $MOCK_PORT with a 503 problem" "answers_with_problem http://localhost:$MOCK_PORT/api/v1/projects"
  check "web proxies /api to the mock (503 problem)" "answers_with_problem http://localhost:$WEB_PORT/api/v1/clusters"
else
  check "mock answers on $MOCK_PORT with the seeded project" "curl -fs http://localhost:$MOCK_PORT/api/v1/projects | grep -q support-assistant"
  check "web proxies /api to the mock" "curl -fs http://localhost:$WEB_PORT/api/v1/clusters | grep -q gke-hub"
fi
check "web serves the console on $WEB_PORT" "curl -fs http://localhost:$WEB_PORT/ | grep -q '<div id=\"root\"'"
check "a Chromium for Playwright is installed" "ls ~/.cache/ms-playwright | grep -q '^chromium'"
exit $fail
