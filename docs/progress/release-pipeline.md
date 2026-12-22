# Release pipeline

## 2026-12-22

**Done**

- Versioned releases with release-please, starting at v0.5.0: `.github/workflows/release.yml`,
  `release-please-config.json`, `.release-please-manifest.json`. How to: `docs/releasing.md`.
- `.github/workflows/deploy-production.yml` and `.github/scripts/deploy-dokploy.sh`: deploy a release
  tag through the Dokploy API and wait for the site to report its version and commit. Also run by
  hand, for emergencies and rollbacks.
- Conventional PR title check, as a step of the required CI job.
- Repository rename to `sameedkun/wayplay`, and `TRUSTED_PROXY_HOPS=3` for wayplay.party, in the docs.

**Small decisions**

- The release PR stays a draft until release time. Marking it ready is what starts CI, because GitHub
  doesn't run it for PRs opened with the built-in token. No personal token or GitHub App is needed.
- The first changelog starts after PR 43. Earlier commits don't follow the title convention.
- The compose default of `TRUSTED_PROXY_HOPS` stays 2 (no Cloudflare proxy); production sets 3.
- The Dokploy panel is behind Cloudflare Access, and GitHub passes it with a service token. An Access
  bypass was tried and dropped, because it would leave only the API key protecting `compose.update`.
