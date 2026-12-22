#!/usr/bin/env bash
# Points the Dokploy compose service at a release tag, deploys it, and waits until the site reports
# that version and commit. This repository is public: never print the Dokploy URL, key or replies.
set -euo pipefail

for name in DOKPLOY_URL DOKPLOY_API_KEY DOKPLOY_COMPOSE_ID; do
  if [ -z "${!name:-}" ]; then
    echo "::error::The repository secret $name is missing (docs/deploy-checklist.md)."
    exit 1
  fi
done
: "${SITE_URL:?}" "${TAG:?}" "${VERSION:?}" "${COMMIT:?}"
timeout_seconds=${DEPLOY_TIMEOUT_SECONDS:-600}
interval_seconds=${DEPLOY_INTERVAL_SECONDS:-10}

api=${DOKPLOY_URL%/}
api=${api%/api}/api

# curl with the API key, which stays out of the process list. Errors are dropped: they name the server.
dokploy_curl() {
  printf 'header = "x-api-key: %s"\n' "$DOKPLOY_API_KEY" | curl -s --max-time 60 -K - "$@" 2> /dev/null
}

# dokploy <endpoint> <json>. Reports only the status code.
dokploy() {
  local status
  status=$(dokploy_curl -o /dev/null -w '%{http_code}' \
    -H 'Content-Type: application/json' --data "$2" "$api/$1") || true
  case $status in
    2??) echo "Dokploy $1: OK" ;;
    000) echo "::error::Could not reach Dokploy for $1. Check DOKPLOY_URL."; return 1 ;;
    401 | 403) echo "::error::Dokploy refused $1 (HTTP $status). Check DOKPLOY_API_KEY."; return 1 ;;
    *) echo "::error::Dokploy $1 failed (HTTP $status). Check DOKPLOY_URL and DOKPLOY_COMPOSE_ID."; return 1 ;;
  esac
}

# "<version> <commit>" reported by a path of the site, or "unavailable".
reported() {
  curl -fsS --max-time 10 -H 'Cache-Control: no-cache' "$SITE_URL$1?deploy=$RANDOM$RANDOM" 2> /dev/null |
    jq -er 'select(.version and .commit) | "\(.version) \(.commit)"' 2> /dev/null || echo unavailable
}

# Dokploy clones with `git clone --branch <ref>`, which takes a tag. Pinning the ref means a later
# commit on main can never slip into this deploy, and an older tag really deploys the older code.
# The reply also holds the service's environment, so only the source type is ever kept from it.
source_type=$(dokploy_curl -f -G --data-urlencode "composeId=$DOKPLOY_COMPOSE_ID" "$api/compose.one" |
  jq -r '.sourceType // empty' 2> /dev/null) || true
case $source_type in
  git) ref_field=customGitBranch ;;
  github) ref_field=branch ;;
  "") echo "::error::Could not read the compose service from Dokploy. Check the three DOKPLOY_* secrets."; exit 1 ;;
  *) echo "::error::The Dokploy service must use a Git or GitHub source to deploy a tag."; exit 1 ;;
esac
dokploy compose.update "$(jq -nc --arg id "$DOKPLOY_COMPOSE_ID" --arg field "$ref_field" --arg tag "$TAG" \
  '{composeId: $id, ($field): $tag}')"
dokploy compose.deploy "$(jq -nc --arg id "$DOKPLOY_COMPOSE_ID" --arg title "Release $TAG" \
  '{composeId: $id, title: $title}')"

want="$VERSION $COMMIT"
echo "Waiting for $SITE_URL to report: $want"
deadline=$((SECONDS + timeout_seconds))
while :; do
  server=$(reported /ws/health)
  web=$(reported /version.json)
  echo "server: $server | web: $web"
  if [ "$server" = "$want" ] && [ "$web" = "$want" ]; then
    echo "Deployed $TAG ($COMMIT)." | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
    exit 0
  fi
  ((SECONDS < deadline)) || break
  sleep "$interval_seconds"
done
echo "::error::$SITE_URL did not report $want within $((timeout_seconds / 60)) minutes (server: $server, web: $web). See the Deployments log in Dokploy."
exit 1
