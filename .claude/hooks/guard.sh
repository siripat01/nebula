#!/usr/bin/env bash
# PreToolUse guard. Exit 2 blocks the tool call and shows stderr to Claude.
# - Edit/Write: refuse to write secret-bearing files.
# - Bash `git commit`: refuse if staged changes add a secret file or secret-looking text.
set -euo pipefail

input=$(cat)
tool=$(jq -r '.tool_name // ""' <<<"$input")

secret_path='(^|/)(\.env(\.[^/]*)?|[^/]*\.(pem|key|p12|pfx|tfstate|tfstate\.backup)|kubeconfig[^/]*|credentials\.json|id_(rsa|ed25519|ecdsa))$'
allowed_path='(^|/)\.env\.example$'
secret_text='AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{20,}|"type": *"service_account"'

is_secret_path() { grep -Eq "$secret_path" <<<"$1" && ! grep -Eq "$allowed_path" <<<"$1"; }

case "$tool" in
  Edit|Write|MultiEdit|NotebookEdit)
    path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$input")
    if [[ -n "$path" ]] && is_secret_path "$path"; then
      echo "Blocked: $path looks like a secret file. Nebula keeps no secrets in the repo; use workload identity or a cloud secret manager." >&2
      exit 2
    fi
    ;;
  Bash)
    cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
    grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit' <<<"$cmd" || exit 0
    root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
    files=$(git -C "$root" diff --cached --name-only --diff-filter=ACMR)
    diff=$(git -C "$root" diff --cached --diff-filter=ACMR -U0)
    if grep -Eq '(^|[[:space:]])-[a-zA-Z]*a' <<<"$cmd"; then
      files+=$'\n'$(git -C "$root" diff --name-only --diff-filter=ACMR)
      diff+=$'\n'$(git -C "$root" diff --diff-filter=ACMR -U0)
    fi
    while IFS= read -r f; do
      if [[ -n "$f" ]] && is_secret_path "$f"; then
        echo "Blocked commit: $f looks like a secret file. Unstage it with: git restore --staged '$f'" >&2
        exit 2
      fi
    done <<<"$files"
    if grep -E '^\+' <<<"$diff" | grep -Eq "$secret_text"; then
      echo "Blocked commit: the staged diff contains text that looks like a credential (AWS key, private key, Anthropic key or GCP service-account JSON). Remove it before committing." >&2
      exit 2
    fi
    ;;
esac
exit 0
