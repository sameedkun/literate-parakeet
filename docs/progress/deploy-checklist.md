# Deploy checklist (overnight item 5)

## 2026-12-15

- Wrote `docs/deploy-checklist.md`: Cloudflare DNS, Dokploy Compose service, every env var, verification
  (`/ws/health` plus a two-device test game), rollback, and volume backup/restore.
- Source of truth for the variables: `apps/server/src/config.ts` and `docker-compose.yml`.
- Not verified here: the steps in Dokploy and Cloudflare themselves (no access, deploy is the owner's);
  the backup/restore commands were not run against a real volume.
