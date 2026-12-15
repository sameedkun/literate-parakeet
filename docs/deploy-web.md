# Web deploys (Cloudflare Pages)

`.github/workflows/deploy-web.yml` builds `apps/web` and deploys it to Cloudflare Pages:

| Trigger                  | URL                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| Pull request (same repo) | `https://pr-<number>.<project>.pages.dev`, commented on the PR and updated on every push |
| Push to `main`           | `https://<project>.pages.dev` (stable)                                                   |

`<project>` is the Pages project name: the repository variable `CLOUDFLARE_PAGES_PROJECT` if set,
otherwise the repository name. If that name is taken on Pages, Cloudflare adds a suffix to the
subdomain; the workflow reads the real one from the API. URLs are public (no login).

Until the secrets exist, the job passes with a warning and deploys nothing. Fork PRs are skipped
(they never get secrets). The Pages project is created by the first run. Old PR previews are not
deleted when a PR closes; they can be removed in the Cloudflare dashboard.

## One-time setup

1. **Account ID:** Cloudflare dashboard → Workers & Pages → the Account ID is shown in the right
   sidebar (or in the dashboard URL after `/`).
2. **API token:** My Profile → API Tokens → Create Token → Create Custom Token. Permission:
   **Account → Cloudflare Pages → Edit**. Account Resources: include only your account. Nothing
   else (no zone or user permissions).
3. **GitHub secrets** (repo → Settings → Secrets and variables → Actions → New repository secret):
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Optional: a repository **variable** `CLOUDFLARE_PAGES_PROJECT` to choose the project name.

No other dashboard steps. This workflow is not a required check on `main`, so a failing deploy never
blocks a merge.
