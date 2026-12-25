#!/usr/bin/env bash
# Runs Gradle. If a library server (Maven Central, Google) answered «429 Too Many Requests»,
# it waits and tries again, up to three times; any other failure stops at once.
set -uo pipefail
log="$(mktemp)"
trap 'rm -f "$log"' EXIT
for intento in 1 2 3; do
  gradle --no-daemon --console=plain "$@" 2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  [[ "$status" -eq 0 ]] && exit 0
  grep -q 'status code 429' "$log" || exit "$status"
  if [[ "$intento" -lt 3 ]]; then
    echo "::warning::El servidor de librerías limitó las descargas (429); reintento en $((intento * 60)) s."
    sleep $((intento * 60))
  fi
done
exit "$status"
