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

## 2026-12-15 (later): protection

- Owner chose option B of proposal 0005. `apps/server/src/limits.ts`: invite key (`CREATE_KEY`) for
  creating rooms, room caps (total and per guest), per-address connection cap and join/create rate
  limit (real client address from `X-Forwarded-For` with `TRUSTED_PROXY_HOPS`), `PUBLIC_ROOMS=false`.
  Tests: `apps/server/test/limits.test.ts` (unit + real clients).
- **For thread D:** the "Create room" screen needs an optional field for the invite key, sent as
  `createKey` in the create options (`JoinOptions.createKey`); the server answers "An invite key is
  needed to create a room" when it is missing or wrong. Remember it in `localStorage`.
- Not done: disk cap (room cap bounds saved games).
