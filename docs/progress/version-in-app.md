# Version in the app, What's new and update prompt

## 2026-12-22

**Done**

- **Build info** (`scripts/build-info.ts`): version from the root `package.json`, commit from
  `GIT_COMMIT` if set, else from the files in `.git` (branch or detached tag), else `dev`. The
  Docker context lets in only `.git/HEAD`, `refs` and `packed-refs`, never `.git/config`.
- **Shown** as "WayPlay v0.5.0 · abc1234" under Home and in Settings → About. The server logs it at
  startup, and `/ws/health` returns `{ ok, version, commit }`. The web host has the same two values
  in `/version.json`, so a deploy check can tell the two containers apart.
- **What's new** (`apps/web/src/app/whats-new.json`): 3 to 5 sentences for players per minor
  version, shown once on Home and again from Settings → About. A unit test fails when the version
  being released has no entry, so a release PR stays red until the notes are on main.
- **New version prompt** on the online screens: the app compares its version with the server's when
  Play online opens and each time a room is joined, rejoined or refused. Reload installs the new
  service worker first, because a plain reload would come from the old cache.

**Decided**

- Returning players without a stored version are recognised by any `estates.*` key in localStorage;
  new players get the current version stored silently. The dialog opens only on Home, never in a game.
- Patch releases and roll backs show no news. After skipping versions, only the latest news shows.
- Only the version is compared, not the commit.
- If the web host still serves this same version (mid-deploy), Reload says to try again in a minute
  instead of reloading, so it can't loop. "Later" hides the prompt until the next check.
- No protocol message changed: the check reads `/health` over HTTP. Hosts without a game server (PR
  previews), servers that don't say their version, and development builds never prompt.

**Limit:** apps opened before v0.5.0 don't have this check, so they can't show the prompt for that
release. They get the old "Restart to update" note on Home.

**Tests:** `build-info.test.ts`, `/health` in `lifecycle.test.ts`, `version.test.ts`, and
`update.e2e.ts` (two real builds, a real service worker swap in the middle of an online game).
