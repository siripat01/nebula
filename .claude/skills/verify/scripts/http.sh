# `curl -f` treats the `errors` scenario's 503 as a failure, so these helpers read the status
# code and content type instead.

http_status() { curl -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || true; }

http_type() { curl -s -o /dev/null -w '%{content_type}' "$1" 2>/dev/null | cut -d';' -f1 | tr 'A-Z' 'a-z'; }

answers_with_problem() {
  [ "$(http_status "$1")" = "503" ] && [ "$(http_type "$1")" = "application/problem+json" ]
}

answers_ok_or_problem() {
  local status
  status="$(http_status "$1")"
  [ "$status" = "200" ] || [ "$status" = "503" ]
}
