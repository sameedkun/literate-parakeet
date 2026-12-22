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
# Cloudflare offers both as whole headers ("CF-Access-Client-Id: ..."); keep only the value.
access_id=${access_id##*:}
access_secret=${access_secret##*:}
if [ -n "$access_id$access_secret" ]; then
  if ! [[ $access_id =~ ^[0-9a-f]+\.access$ ]]; then
    echo "::warning::CF_ACCESS_CLIENT_ID doesn't look like a Client ID (letters and digits ending in .access)."
  fi
  if ! [[ $access_secret =~ ^([0-9a-f]{64}|cfast_[0-9A-Za-z]{48})$ ]]; then
    echo "::warning::CF_ACCESS_CLIENT_SECRET doesn't look like a Client Secret (cfast_ and 48 letters or digits, or 64 letters and digits on older tokens)."
  fi
fi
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

# Who refused a call, from its reply. Prints only fixed words and Dokploy's error code.
refused_by() {
  local code
  code=$(jq -r '.code // .data.code // .error.data.code // empty' 2> /dev/null < "$reply_file" | grep -xE '[A-Z_]{1,40}') || true
  if [ -n "$code" ]; then
    echo "Dokploy itself refused it ($code): check that DOKPLOY_API_KEY's user may do this."
  elif grep -qi 'cloudflare access' "$reply_file"; then
    echo "Cloudflare Access refused the service token: check CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET and the Service Auth policy."
  elif grep -qi 'cloudflare' "$reply_file"; then
    echo "Cloudflare blocked it, but not with an Access page: check its security events and bot settings."
  else
    echo "Check DOKPLOY_API_KEY, and what is in front of Dokploy."
  fi
}

reply_file=$(mktemp)
trap 'rm -f "$reply_file"' EXIT

# dokploy <endpoint> <curl arguments>: leaves the reply in $reply_file, and explains a failure without
# naming the server.
dokploy() {
  local endpoint=$1 status
  shift
  status=$(dokploy_curl -o "$reply_file" -w '%{http_code}' "$@" "$api/$endpoint") || true
  case $status in
    2??) echo "Dokploy $endpoint: OK" ;;
    000) echo "::error::Could not reach Dokploy for $endpoint. Check DOKPLOY_URL."; return 1 ;;
    3??) echo "::error::$endpoint was redirected (HTTP $status) $(redirect_kind "$endpoint")"; return 1 ;;
    401 | 403) echo "::error::$endpoint was refused (HTTP $status). $(refused_by)"; return 1 ;;
    *) echo "::error::Dokploy $endpoint failed (HTTP $status). Check DOKPLOY_URL and DOKPLOY_COMPOSE_ID."; return 1 ;;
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
dokploy compose.one -G --data-urlencode "composeId=$DOKPLOY_COMPOSE_ID"
source_type=$(jq -r '.sourceType // empty' 2> /dev/null < "$reply_file") || true
: > "$reply_file"
case $source_type in
  git) ref_field=customGitBranch ;;
  github) ref_field=branch ;;
  "") echo "::error::DOKPLOY_URL answered, but not with a compose service. Check that it is the address of the Dokploy panel."; exit 1 ;;
  *) echo "::error::The Dokploy service must use a Git or GitHub source to deploy a tag."; exit 1 ;;
esac
json="Content-Type: application/json"
dokploy compose.update -H "$json" --data "$(jq -nc --arg id "$DOKPLOY_COMPOSE_ID" --arg field "$ref_field" --arg tag "$TAG" \
  '{composeId: $id, ($field): $tag}')"
dokploy compose.deploy -H "$json" --data "$(jq -nc --arg id "$DOKPLOY_COMPOSE_ID" --arg title "Release $TAG" \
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
