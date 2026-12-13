#!/usr/bin/env bash
# Self-test of .github/scripts/gh-api.sh against the real GitHub API (read-only).
# Pinned facts: commit 14b5124d (PR #383 merge) has successful B3 and B4 push runs on main.
set -Euo pipefail
cd "$(dirname "$0")/../.." || exit 1
source .github/scripts/gh-api.sh
export GH_POLL_INTERVAL=1 GH_API_BASE_DELAY=1
KNOWN=14b5124d9ff892e476d1abe5ae84f89fbcb1696b
fail=0
check() { # name expected-pattern actual
  # shellcheck disable=SC2053 # $2 is a glob pattern on purpose
  if [[ "$3" == $2 ]]; then echo "ok   - $1 ($3)"; else echo "FAIL - $1: expected $2, got $3"; fail=1; fi
}

check "B3 run of a known commit" 'completed:success#*' "$(run_state .github/workflows/b3-tenant-isolation-candidate.yml "$KNOWN")"
check "B4 run of a known commit" 'completed:success#*' "$(run_state .github/workflows/b4-verification.yml "$KNOWN")"
check "unknown commit has no run" 'missing' "$(run_state .github/workflows/b4-verification.yml 0000000000000000000000000000000000000000)"

# Pinned regression case: this main commit has a completed, failed SonarCloud Quality Gate.
SONAR_FAILED=25e8e819069e49ff2c36b29dd0f8c858ffcba6b8
check "SonarCloud failure is visible for exact SHA" 'completed:failure#*' "$(check_state "SonarCloud Code Analysis" "$SONAR_FAILED")"
wait_for_check "SonarCloud Code Analysis" "$SONAR_FAILED" 2 >/dev/null 2>&1
check "wait_for_check blocks a failed Quality Gate" '1' "$?"

gh_get "repos/$GITHUB_REPOSITORY/actions/runs/1" >/dev/null 2>&1; check "404 is reported as 404" '4' "$?"
GH_API_MAX_ATTEMPTS=1 gh_get "repos/$GITHUB_REPOSITORY/commits/not-a-sha" >/dev/null 2>&1; check "422 is reported as 422" '5' "$?"

# The defect this helper exists for: -f fields must not turn a read into a POST.
body="$(gh_get "repos/$GITHUB_REPOSITORY/contents/scripts/deploy-docker.sh" -f ref="$KNOWN")"
check "GET with -f fields reads the file" 'ok' "$([[ "$(jq -r .type <<<"$body")" == file ]] && echo ok || echo no)"

wait_for_run .github/workflows/b4-verification.yml "$KNOWN" 30 >/dev/null; check "wait_for_run returns on success" '0' "$?"
wait_for_run .github/workflows/b4-verification.yml 0000000000000000000000000000000000000000 2 >/dev/null 2>&1; check "wait_for_run times out" '1' "$?"

exit "$fail"
