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
   **wayplay.party runs Proxied with Full (strict)**, so its `TRUSTED_PROXY_HOPS` is `3` (step 3).
4. Make sure the server's firewall allows inbound 80 and 443.

## 2. Dokploy: create the service

1. **Projects**, create or open a project, **Create Service**, **Compose**.
2. Name `wayplay`. Compose type **Docker Compose**.
3. **Source**: GitHub, repository `sameedkun/wayplay`, branch `main`, compose path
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
TRUSTED_PROXY_HOPS=3
```

`TRUSTED_PROXY_HOPS` is **3** with the Cloudflare proxy on (Cloudflare + Traefik + nginx, as on
wayplay.party) and **2** with DNS only. Change it whenever you switch the proxy on or off.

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

Only a published release deploys (`docs/releasing.md`). GitHub Actions tells Dokploy which release
tag to build, starts the deploy, and waits until the site reports the new version.

### Set up once

1. **Dokploy, Auto Deploy off:** the compose service, **General** tab, turn off **Auto Deploy**. If the
   repository has an old Dokploy webhook (GitHub, **Settings**, **Webhooks**), delete it.
2. **Dokploy API key:** **Settings**, **Profile** (`/dashboard/settings/profile`), section
   **API/CLI Keys**, **Generate New Key**. Copy it at once. If it has an expiry date, deploys stop
   working on that day.
3. **Compose ID:** open the compose service in Dokploy. The address ends in
   `/services/compose/<compose ID>`; leave out anything after a further `/` or `?`.
4. **GitHub secrets:** **Settings**, **Secrets and variables**, **Actions**, **New repository secret**:

   | Secret               | Value                                                            |
   | -------------------- | ---------------------------------------------------------------- |
   | `DOKPLOY_URL`        | Address of the Dokploy panel, e.g. `https://dokploy.example.com` |
   | `DOKPLOY_API_KEY`    | The key from step 2                                              |
   | `DOKPLOY_COMPOSE_ID` | The ID from step 3                                               |

   Use an `https` address, reachable from the internet: the key is sent to it from GitHub.

   If the Dokploy panel is behind a **Cloudflare Access** login (as for wayplay.party), GitHub's
   calls must get past it. In Cloudflare **Zero Trust**, **Access controls**, **Applications**, add a
   separate application for these paths of the panel's hostname, with one policy: action **Bypass**,
   include **Everyone**. The panel itself keeps its login.

   | Path                                     | Why                                                   |
   | ---------------------------------------- | ----------------------------------------------------- |
   | `dokploy.example.com/api/compose.one`    | reads whether the service uses a Git or GitHub source |
   | `dokploy.example.com/api/compose.update` | points the service at the release tag                 |
   | `dokploy.example.com/api/compose.deploy` | starts the deploy                                     |

   On these paths only the Dokploy API key protects the server: anyone can call them, and whoever
   has the key can read the service's environment, change it and deploy. So keep Dokploy up to date,
   don't bypass all of `/api`, and replace the key if it may have leaked. The deploy webhook paths
   (`/api/deploy`, `/api/deploy/*`) are not used by releases.

   **Alternative, a service token instead of the bypass** (GitHub alone gets through): create one under
   **Access controls**, **Service credentials**, **Service Tokens**; add a policy with action **Service
   Auth** that includes it to the application protecting Dokploy; and add its Client ID and Client
   Secret as the GitHub secrets `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. Without these two
   secrets the workflow simply doesn't send a token. Deploys stop when the token expires.

5. **GitHub, release PRs:** **Settings**, **Actions**, **General**, **Workflow permissions**, tick
   **Allow GitHub Actions to create and approve pull requests**.
6. **GitHub, squash titles:** **Settings**, **General**, **Pull Requests**, **Allow squash merging**,
   default commit message **Pull request title and commit details**. Otherwise a PR with one commit
   is merged under the commit's title, and the changelog misses it.

### Each release

Merging the release PR deploys it. The first build takes several minutes. The workflow fails if
`/ws/health` and `/version.json` don't both report the new version and commit within 10 minutes; the
reason is then in Dokploy, the service, **Deployments**. Every deploy restarts the server; games are
saved and players reconnect automatically (about a minute).

### By hand (emergencies)

GitHub, **Actions**, **Deploy production**, **Run workflow**, branch `main`. Leave the tag empty for the
latest release, or enter one such as `v0.5.0`. Only published releases can be deployed, so an urgent
fix still goes through a PR and a release. **Deploy** in Dokploy rebuilds the last deployed tag.

## 5. Verify

Run these from any terminal (use your hostname):

```
curl -fsS https://wayplay.party/ws/health          # {"ok":true,"version":"0.5.0","commit":"abc1234"}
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

- **Go back to an older release:** GitHub, **Actions**, **Deploy production**, **Run workflow**, enter
  the older tag (for example `v0.5.0`). It builds that tag's code and passes only when the site
  reports that version and commit. The oldest release this works for is `v0.5.0`.
- **Then fix `main`:** the next release contains everything on `main`, so revert or fix the bad change
  through a PR (`fix: ...` or `revert: ...`) before releasing again.
- **If GitHub Actions is down:** Dokploy, the service, **General**, set the branch to the older tag, save,
  **Deploy**.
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
