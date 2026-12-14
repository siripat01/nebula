#!/usr/bin/env bash
# Stops the servers up.sh started and removes the run dir. Evidence under .verify-evidence is kept.
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
RUN_DIR="$ROOT/.verify-run"
if [ -f "$RUN_DIR/pids" ]; then
  while read -r pid; do kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null; done <"$RUN_DIR/pids"
  sleep 0.5
  while read -r pid; do kill -9 -- "-$pid" 2>/dev/null || true; done <"$RUN_DIR/pids"
fi
rm -rf "$RUN_DIR"
echo "Stopped."
