# Dokploy deployment (thread F)

## 2026-12-15

**Done**

- Dockerfiles for web (nginx) and server, `docker-compose.yml`, nginx config with a `/ws` WebSocket
  proxy, `docs/deploy-dokploy.md` with the Dokploy steps, CI workflow `docker.yml` smoke-testing the
  stack.
- Proposal 0005 (server protection) written; waiting for the owner's decision.

**Verified locally:** the server build steps from the Dockerfile (`pnpm install --filter`,
`build`, `pnpm deploy --prod --legacy`) and that the deployed bundle starts and answers `/health`;
`nginx -t` on the config. **Not verified locally:** the Docker image builds (no registry
certificates in the sandbox); CI's Docker workflow does that.

**Needs from the owner:** the Dokploy server access (they create the Compose service themselves
following `docs/deploy-dokploy.md`), the hostname, and the protection decision.

**For thread D:** connect to `${location.origin}/ws` in production.
