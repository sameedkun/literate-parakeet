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

# Tolerate how these get pasted: stray spaces or line breaks, and an address copied with its path.
DOKPLOY_URL=$(tr -d '[:space:]' <<< "$DOKPLOY_URL")
DOKPLOY_API_KEY=$(tr -d '[:space:]' <<< "$DOKPLOY_API_KEY")
DOKPLOY_COMPOSE_ID=$(tr -d '[:space:]' <<< "$DOKPLOY_COMPOSE_ID")
# Optional: a Cloudflare Access service token, when the Dokploy panel is behind an Access login.
access_id=$(tr -d '[:space:]' <<< "${CF_ACCESS_CLIENT_ID:-}")
access_secret=$(tr -d '[:space:]' <<< "${CF_ACCESS_CLIENT_SECRET:-}")
if ! [[ $DOKPLOY_URL =~ ^https?://[^/]+ ]]; then
  echo "::error::DOKPLOY_URL must start with https:// (or http://)."
  exit 1
fi
api=${BASH_REMATCH[0]}/api

# curl with the credentials, kept out of the process list. Errors are dropped: they name the server.
dokploy_curl() {
  {
    printf 'header = "x-api-key: %s"\n' "$DOKPLOY_API_KEY"
    if [ -n "$access_id" ] && [ -n "$access_secret" ]; then
      printf 'header = "CF-Access-Client-Id: %s"\n' "$access_id"
      printf 'header = "CF-Access-Client-Secret: %s"\n' "$access_secret"
    fi
  } | curl -s --max-time 60 -K - "$@" 2> /dev/null
}

# Where a redirected call was sent, in words: the target itself would name the server. No key is sent.
redirect_kind() {
  local target
  target=$(curl -s -o /dev/null -w '%{redirect_url}' --max-time 30 "$api/$1" 2> /dev/null) || true
  case $target in
    https://*.cloudflareaccess.com/*) echo "to a Cloudflare Access login. Check CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET and the Service Auth policy (docs/deploy-checklist.md)." ;;
    "https://${api#http://}"*) echo "to https. Start DOKPLOY_URL with https://." ;;
    "${api%/api}"/* | /*) echo "to another page of the same site. Check that DOKPLOY_URL is the Dokploy panel." ;;
    "") echo "only when called with the key. Check DOKPLOY_API_KEY." ;;
    *) echo "to another site, probably a login page in front of Dokploy." ;;
  esac
}

# check_status <endpoint> <status>: explains a failed call without naming the server.
check_status() {
  case $2 in
    2??) echo "Dokploy $1: OK" ;;
    000) echo "::error::Could not reach Dokploy for $1. Check DOKPLOY_URL."; return 1 ;;
    3??) echo "::error::$1 was redirected (HTTP $2) $(redirect_kind "$1")"; return 1 ;;
    401 | 403) echo "::error::Dokploy refused $1 (HTTP $2). Check DOKPLOY_API_KEY, and that nothing in front of Dokploy blocks GitHub."; return 1 ;;
    *) echo "::error::Dokploy $1 failed (HTTP $2). Check DOKPLOY_URL and DOKPLOY_COMPOSE_ID."; return 1 ;;
  esac
}

# dokploy <endpoint> <json>
dokploy() {
  local status
  status=$(dokploy_curl -o /dev/null -w '%{http_code}' \
    -H 'Content-Type: application/json' --data "$2" "$api/$1") || true
  check_status "$1" "$status"
}

# "<version> <commit>" reported by a path of the site, or "unavailable".
reported() {
  curl -fsS --max-time 10 -H 'Cache-Control: no-cache' "$SITE_URL$1?deploy=$RANDOM$RANDOM" 2> /dev/null |
    jq -er 'select(.version and .commit) | "\(.version) \(.commit)"' 2> /dev/null || echo unavailable
}

# Dokploy clones with `git clone --branch <ref>`, which takes a tag. Pinning the ref means a later
# commit on main can never slip into this deploy, and an older tag really deploys the older code.
# The reply also holds the service's environment, so only the source type is ever kept from it.
reply=$(dokploy_curl -w '\n%{http_code}' -G --data-urlencode "composeId=$DOKPLOY_COMPOSE_ID" \
  "$api/compose.one") || true
check_status compose.one "${reply##*$'\n'}"
source_type=$(jq -r '.sourceType // empty' 2> /dev/null <<< "${reply%$'\n'*}") || true
unset reply
case $source_type in
  git) ref_field=customGitBranch ;;
  github) ref_field=branch ;;
  "") echo "::error::DOKPLOY_URL answered, but not with a compose service. Check that it is the address of the Dokploy panel."; exit 1 ;;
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
