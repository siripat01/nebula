# Sourced by up.sh and doctor.sh. `curl -f` treats the `errors` scenario's 503 as a failure,
# so these helpers read the status code and content type instead.

# http_status URL: the status code, or 000 when nothing answers.
http_status() { curl -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || true; }

# http_type URL: the response content type, lowercased and without parameters.
http_type() { curl -s -o /dev/null -w '%{content_type}' "$1" 2>/dev/null | cut -d';' -f1 | tr 'A-Z' 'a-z'; }

# answers_with_problem URL: the mock is up and answering `errors` with a problem+json 503.
answers_with_problem() {
  [ "$(http_status "$1")" = "503" ] && [ "$(http_type "$1")" = "application/problem+json" ]
}
