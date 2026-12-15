# Overnight questions (decided for the owner)

## Deploy checklist

- **Cloudflare proxy on first deploy?** Decided: DNS only (grey cloud) first so Let's Encrypt works,
  proxied + Full (strict) optional afterwards.
- **Auto Deploy on push?** Decided: documented as optional and off for the first deploy.
- **Backups:** documented a manual tar of the `game-data` volume, plus Dokploy Volume Backups as optional
  (needs an S3 destination).
