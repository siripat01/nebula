#!/usr/bin/env bash
# Starts the mock API and the web dev server on private ports and waits until the console renders data.
# Usage: scripts/up.sh [scenario]   scenario: healthy (default) | empty | degraded | slow | errors
set -euo pipefail
# shellcheck source=http.sh
. "$(dirname "$0")/http.sh"
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCENARIO="${1:-healthy}"
MOCK_PORT="${VERIFY_MOCK_PORT:-4410}"
WEB_PORT="${VERIFY_WEB_PORT:-5410}"
RUN_DIR="$ROOT/.verify-run"

if [ -f "$RUN_DIR/pids" ]; then
  echo "A verify run is already up ($RUN_DIR/pids). Run scripts/down.sh first." >&2
  exit 1
fi
for port in "$MOCK_PORT" "$WEB_PORT"; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "Port $port is taken by something this skill did not start. Refusing to drive it." >&2
    exit 1
  fi
done

mkdir -p "$RUN_DIR"
cd "$ROOT"
corepack pnpm i --frozen-lockfile >"$RUN_DIR/install.log" 2>&1 || { tail -20 "$RUN_DIR/install.log" >&2; exit 1; }
corepack pnpm --filter @nebula/web gen >"$RUN_DIR/gen.log" 2>&1
corepack pnpm --filter @nebula/mock gen >>"$RUN_DIR/gen.log" 2>&1

# setsid gives each server its own process group, so down.sh can stop exactly what this script started.
PORT="$MOCK_PORT" NEBULA_MOCK_SCENARIO="$SCENARIO" \
  setsid corepack pnpm --filter @nebula/mock exec tsx src/index.ts >"$RUN_DIR/mock.log" 2>&1 &
echo "$!" >"$RUN_DIR/pids"
NEBULA_API_URL="http://localhost:$MOCK_PORT" \
  setsid corepack pnpm --filter @nebula/web exec vite --port "$WEB_PORT" --strictPort >"$RUN_DIR/web.log" 2>&1 &
echo "$!" >>"$RUN_DIR/pids"
echo "$SCENARIO" >"$RUN_DIR/scenario"

# Ready means the web server serves the page and the /api proxy reaches the mock. The mock answers
# 200 normally and 503 under `errors`; a dead mock gives the proxy's 502 or 504 instead.
for _ in $(seq 1 150); do
  proxied="$(http_status "http://localhost:$WEB_PORT/api/v1/projects")"
  if [ "$(http_status "http://localhost:$WEB_PORT/")" = "200" ] && { [ "$proxied" = "200" ] || [ "$proxied" = "503" ]; }; then
    echo "Ready: console http://localhost:$WEB_PORT  mock http://localhost:$MOCK_PORT  scenario $SCENARIO"
    exit 0
  fi
  sleep 0.4
done
echo "Not ready after 60 s. Logs in $RUN_DIR/*.log" >&2
"$ROOT/.claude/skills/verify/scripts/down.sh" >/dev/null
exit 1
