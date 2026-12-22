# Releasing

The product has one version (SemVer, `0.x` for now) in the root `package.json`. Only a published
release deploys to wayplay.party; merging a normal PR does not.

## From PR to release

1. **PR titles are conventional commits**, because squash merges use the title:
   `feat: ...` (minor version), `fix: ...` or `perf: ...` (patch), and `docs`, `test`, `refactor`,
   `build`, `ci`, `chore`, `style`, `revert` for the rest. Add `!` for a breaking change
   (`feat!: ...`; still a minor version before 1.0). `feat`, `fix`, `perf` and `revert` titles become
   lines of `CHANGELOG.md`, so write them for players. CI checks the title in the required
   "Typecheck, lint, test, build" job. After fixing a title, re-run that job.
2. `.github/workflows/release.yml` (release-please) runs on every push to `main` and keeps one
   **draft** PR up to date, `chore(main): release X.Y.Z`, with the version bump and the changelog.
   It appears once something releasable is merged. Never edit its branch or `CHANGELOG.md` by hand:
   release-please rewrites them.
3. Merging that PR tags `vX.Y.Z`, publishes the GitHub release and runs
   `.github/workflows/deploy-production.yml`, which deploys `main` and waits for
   the site to report the new version.

## Making a release

Claude does this at the end of a batch of work, at most about once a day unless a fix is urgent.

1. For a new minor version, first merge the player-facing notes to `main` in a normal PR: an `"X.Y"`
   entry in `apps/web/src/app/whats-new.json` (3 to 5 plain sentences). A test keeps the release PR
   red without them. Patch releases need no notes.
2. Open the release PR and click **Ready for review**. This starts CI: GitHub does not run it by
   itself for a PR opened by GitHub Actions. If `main` moves afterwards, release-please pushes a new
   commit without CI: convert the PR to a draft and mark it ready again.
3. When the required checks pass, squash-merge it, keeping the PR title. **From here until the deploy
   has finished, merge nothing else**: Dokploy builds `main`, so another merge would slip into the
   deploy or make it fail.
4. Watch the **Release** workflow until its **Deploy** job is green, then tell the user the version
   and the main changes.

If the deploy fails, fix the cause and use **Re-run failed jobs**, or run **Deploy production** by
hand (it deploys the current `main`). Rolling back: `docs/deploy-checklist.md`, step 6.

## Why it works this way

- Releases made with GitHub's built-in token don't fire "release published" for other workflows, so
  `release.yml` calls the deploy directly. The `release` trigger in `deploy-production.yml` covers
  releases published by hand. This avoids a personal token or a GitHub App.
- Dokploy stays on branch `main` and the workflow calls only `compose.deploy`. Pinning the release tag
  would need `compose.update` open through Cloudflare Access, where a leaked API key could change the
  code that runs on the server. Instead, the workflow checks that `main` is the release commit before
  it deploys, and that the site reports that commit afterwards. The price is the no-merges window, and
  that a rollback is a revert plus a patch release.
