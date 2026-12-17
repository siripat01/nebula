#!/usr/bin/env bash
set -euo pipefail

K=(kubectl --context kind-nebula -n nebula-system)

token="$("${K[@]}" get secret nebula-api-token -o jsonpath='{.data.token}' 2>/dev/null | base64 -d || true)"

if [[ -z "$token" ]]; then
  token="$(openssl rand -hex 32)"
  "${K[@]}" create secret generic nebula-api-token --from-literal=token="$token" >/dev/null
fi

mkdir -p .nebula
( umask 077; printf '%s' "$token" > .nebula/token.tmp )
mv .nebula/token.tmp .nebula/token
echo "dev token ready in .nebula/token"

exit 0