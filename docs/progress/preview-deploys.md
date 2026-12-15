# Preview deploys

## 2026-12-15

**Done**

- `.github/workflows/deploy-web.yml`: builds `apps/web` and deploys it to Cloudflare Pages with
  Wrangler. PRs (same repo only) go to `pr-<number>.<project>.pages.dev` with a sticky PR comment;
  `main` goes to `<project>.pages.dev`. Setup, secrets and token permissions: `docs/deploy-web.md`.
- Without the secrets the job passes with a warning, so CI stays green until they are added.

**Not verified here:** the deploy itself needs the Cloudflare secrets; the first real run is this
PR once they are added (re-run the job). YAML and Prettier were checked locally only.

**Open:** the deploy job is not a required check on `main` (by design). Old PR previews are not
cleaned up on close.
