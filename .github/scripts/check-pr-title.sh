#!/usr/bin/env bash
# Fails unless the PR title is a conventional commit: "type: summary", "type(scope): summary",
# or with "!" before the colon for a breaking change.
set -euo pipefail

title=${1-}
types='feat|fix|perf|refactor|docs|test|build|ci|chore|style|revert'
pattern="^($types)(\([a-z0-9./_-]+\))?!?: [^ ].*$"

if [[ $title =~ $pattern ]]; then
  echo "PR title OK"
else
  echo "::error title=PR title is not conventional::Use \"type: summary\", for example \"feat: add a rematch button\" or \"fix(web): keep the chat open\". Types: ${types//|/, }. Then re-run this job."
  exit 1
fi
