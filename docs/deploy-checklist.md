# Deploy checklist (Dokploy + Cloudflare DNS)

Follow top to bottom. Replace `wayplay.party` with your real hostname. Background and file
descriptions: `docs/deploy-dokploy.md`. Protection design: `docs/proposals/0005-server-protection.md`.

You need: a Dokploy server with the GitHub repo connected, a domain managed in Cloudflare, and
about 20 minutes. Nothing here needs a Cloudflare API token (that is only for web PR previews).

## 0. Decide two things first

| Decision   | Recommended                                                                      |
| ---------- | -------------------------------------------------------------------------------- |
| Hostname   | one name for everything, e.g. `wayplay.<yourdomain>`                             |
| Invite key | random letters and numbers (step 3). Share it only with friends who create rooms |

## 1. Cloudflare DNS

1. Cloudflare dashboard, your domain, **DNS**, **Add record**.
2. Type `A`, Name `wayplay` (the subdomain, or `@` for the bare domain), IPv4 = your Dokploy server's public IP, TTL Auto.
   (Use `AAAA` for IPv6, or `CNAME` to an existing hostname that already points at the server.)
3. **Proxy status: DNS only (grey cloud)** for the first deploy, so Let's Encrypt can issue the
   certificate directly. After step 6 passes you may switch it to **Proxied (orange)**; then set
   **SSL/TLS, Overview** to **Full (strict)**. WebSockets work through Cloudflare, and the server pings
   every 5 s, well inside its idle limit. If anything misbehaves after proxying, go back to grey.
4. Make sure the server's firewall allows inbound 80 and 443.

## 2. Dokploy: create the service

1. **Projects**, create or open a project, **Create Service**, **Compose**.
2. Name `wayplay`. Compose type **Docker Compose**.
3. **Source**: GitHub, repository `literate-parakeet`, branch `main`, compose path
   `./docker-compose.yml`. Save.
4. **Domains** tab, **Add domain**:
   - Host `wayplay.party`
   - Path `/`
   - Service name `web`
   - Container port `80`
   - HTTPS on, certificate **Let's Encrypt**
     Only `web` is public; it proxies `/ws/*` to the private `server` container. Do not add a domain
     for `server`.

## 3. Dokploy: environment variables

**Environment** tab. Paste this block, replacing `CREATE_KEY`:

```
CREATE_KEY=<generated, see below>
TRUSTED_PROXY_HOPS=2
```

Generate the key on any machine. Use **letters and numbers only**: `.env` and compose files
mangle `#` (comment), spaces, quotes and `$` (variables), and the server warns at start if the key
has any of them. 32 hex characters:

```
openssl rand -hex 16
```

Everything else is optional and has a working default. Leave a variable out to use the default
(`docker-compose.yml` fills in the defaults).

| Variable                 | Default | Meaning                                                                                                                                                 |
| ------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CREATE_KEY`             | empty   | **Set it.** Letters and numbers only. Needed to create a room; joining by link needs no key. Empty: anyone can create, and the app hides the key field. |
| `TRUSTED_PROXY_HOPS`     | `2`     | Proxies adding `X-Forwarded-For` before the server: Traefik + nginx = 2 (grey cloud). **3** if the Cloudflare proxy (orange cloud) is on.               |
| `MAX_ROOMS`              | `200`   | Rooms open at once                                                                                                                                      |
| `MAX_ROOMS_PER_GUEST`    | `2`     | Rooms one player may have open                                                                                                                          |
| `MAX_CONNECTIONS_PER_IP` | `20`    | Live connections per client address                                                                                                                     |
| `JOINS_PER_MINUTE`       | `30`    | Matchmaking requests (create, join, room list) per address per minute, failed ones included; over it: HTTP 429                                          |
| `PUBLIC_ROOMS`           | `true`  | `false` hides the public room list entirely                                                                                                             |
| `MAX_SAVED_GAME_KB`      | `1024`  | Largest saved game (a full 4-player game is ~40 KB); a bigger one plays on but stops being saved                                                        |
| `MAX_DATA_MB`            | `200`   | All saved games together in the `game-data` volume; past it, saves are skipped                                                                          |
| `SEAT_HOLD_SECONDS`      | `60`    | A dropped player's seat is held this long, then a bot plays it                                                                                          |
| `BOT_DELAY_MS`           | `800`   | Pause before a bot acts                                                                                                                                 |
| `PAUSED_CLOSE_MINUTES`   | `30`    | A game with no person connected is paused at once (bots stop) and closed after this; anyone returning resumes it                                        |
| `FINISHED_CLOSE_MINUTES` | `10`    | A finished game stays open this long for the results (or until everyone has left), unless the host starts a rematch or goes back to the lobby           |

Set inside the compose file, do not add them in Dokploy: `DATA_DIR=/data` (the volume), `PORT=2567`.

Keep the invite key in your password manager. Changing it later only needs an environment edit and
a redeploy; it does not affect running games.

## 4. Deploy

1. Click **Deploy**. The first build takes several minutes (two Docker images). Watch the **Deployments**
   log until it says it finished.
2. Optional, later: auto-deploy on pushes to `main`. Leave it off for the first night if you prefer
   deploying by hand. Every deploy restarts the server; games are saved and players reconnect
   automatically (about a minute).
   - **Source type GitHub** (the Dokploy GitHub app is connected): in the service, turn on the
     **Auto Deploy** toggle. Nothing else to do.
   - **Source type Git** (a plain repository URL, as on wayplay.party): Dokploy cannot subscribe to
     pushes itself, so add the webhook by hand:
     1. In Dokploy, open the service, **Deployments** tab, and copy the **Webhook URL**
        (it contains a secret token; treat it like a password).
     2. On GitHub, the repository, **Settings**, **Webhooks**, **Add webhook**. Payload URL = the
        Dokploy URL, Content type `application/json`, secret empty, event **Just the push event**,
        Active. Save.
     3. GitHub's **Recent Deliveries** tab should show a green `200` for the ping. Dokploy only
        deploys the branch set in **Source** (`main`), so pushes to other branches do nothing.
     4. Test: merge a small change to `main`; a new entry appears under **Deployments**.

## 5. Verify

Run these from any terminal (use your hostname):

```
curl -fsS https://wayplay.party/ws/health          # {"ok":true}
curl -fsSI https://wayplay.party/ | head -1        # HTTP/2 200
curl -fsS https://wayplay.party/ | grep -c 'id="root"'   # 1
```

Then a real game, with two devices (for example your laptop and your phone on mobile data):

1. Open `https://wayplay.party/`, **Play online**, **Create a room**. Paste the invite key
   into the **Invite key** field. Create. (The device remembers it.)
2. Copy the room link, open it on the phone, choose a name, join. Mark both **Ready**, start.
3. Play a few turns, send a chat message, then reload the phone mid-game: it should rejoin the seat.
4. Wrong-key check: in a private window, try Create a room with no key. It must refuse with
   "An invite key is needed to create a room".
5. Install check: on the phone, the browser's **Install app** / **Add to Home screen** is offered.

If `/ws/health` fails or the page loads but online play says it cannot connect, see Troubleshooting.

## 6. Roll back

The code and data are separate, so rolling back never deletes games.

- **Bad deploy, previous version still fine:** Dokploy, the service, **Deployments** tab, pick the
  last good deployment, **Rollback** (or redeploy). If the Rollback button is not available for
  compose services in your Dokploy version, change the branch/commit in **Source** to the last good
  commit and deploy.
- **Via GitHub:** `git revert <bad commit>` through a PR (main is protected), merge, Dokploy redeploys.
- **Emergency stop:** Dokploy, the service, **Stop**. The volume stays.
- Saved games written by a newer version may not load in an older one. If a rollback crosses a
  change to saved games, restore a backup (below) taken before the bad deploy.

## 7. Back up the game-data volume

Saved running games live in the Docker volume `game-data` (path `/data` in the server container).
Nothing else is stateful. Losing the volume loses games in progress, not accounts or anything else.

On the Dokploy server (SSH):

```
# find the real volume name (Dokploy prefixes it with the compose project name)
docker volume ls | grep game-data

# back up (a gzipped tar in the current directory)
docker run --rm -v <volume-name>:/data -v "$PWD":/backup alpine \
  tar czf /backup/game-data-$(date +%F).tgz -C /data .

# restore: stop the service in Dokploy first, then
docker run --rm -v <volume-name>:/data -v "$PWD":/backup alpine \
  sh -c 'rm -rf /data/* && tar xzf /backup/game-data-YYYY-MM-DD.tgz -C /data'
# then Start the service. Restored games come back paused until a player rejoins.
```

Run the backup before risky deploys. For automatic backups, Dokploy's **Volume Backups** (service,
**Volume Backups** tab) can back up `game-data` to S3-compatible storage on a schedule; this needs
a destination you configure under **Settings, S3 Destinations**, so it is optional.

## Troubleshooting

| Symptom                                     | Likely cause and fix                                                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Certificate error / Let's Encrypt fails     | DNS still proxied (orange) or not propagated; set DNS only, wait, redeploy                                                                                          |
| `502` on `/ws/health`                       | server container not healthy yet or crashed: service **Logs**, container `server`. A bad env value (e.g. a negative number) stops it at boot with the variable name |
| App loads, "cannot connect" when playing    | domain routes to the wrong service (must be `web`, port 80), or a proxy in front strips WebSockets                                                                  |
| "An invite key is needed to create a room"  | wrong or missing key in the **Invite key** field                                                                                                                    |
| Everyone behind one network gets "too many" | raise `MAX_CONNECTIONS_PER_IP` / `JOINS_PER_MINUTE`; check `TRUSTED_PROXY_HOPS` (2 grey cloud, 3 orange cloud) so addresses are real ones                           |
| Installed app shows an old version          | open it once online, close fully, reopen (the service worker updates on the next load)                                                                              |
