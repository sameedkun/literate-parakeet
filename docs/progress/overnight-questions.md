# Overnight questions (decided for the owner)

## Deploy checklist

- **Cloudflare proxy on first deploy?** Decided: DNS only (grey cloud) first so Let's Encrypt works,
  proxied + Full (strict) optional afterwards.
- **Auto Deploy on push?** Decided: documented as optional and off for the first deploy.
- **Backups:** documented a manual tar of the `game-data` volume, plus Dokploy Volume Backups as optional
  (needs an S3 destination).

## Server protection limits

1. **Disk cap: what happens when a game is over the cap?** Decided: the game keeps playing and
   just stops being saved (logged once); its last save that fit stays on disk as an earlier restore
   point. The alternative, ending or refusing the game, would punish players for a limit they
   can't see. Defaults: 1 MB per game (a full 4-player game is ~41 KB) and 200 MB total (200 rooms ×
   1 MB). Change with `MAX_SAVED_GAME_KB` / `MAX_DATA_MB`.
2. **Matchmaking rate limit: a new knob or the existing one?** Decided: reuse `JOINS_PER_MINUTE`
   (30) and apply it to every matchmaking HTTP request, failed ones included, instead of only
   joins that reach a room. One setting, and it now also slows down invite-key guessing.
3. **Cloudflare proxy:** with a grey-cloud (DNS only) record, as the deploy checklist starts, keep
   `TRUSTED_PROXY_HOPS=2`. If you later turn the orange cloud on, set `TRUSTED_PROXY_HOPS=3` (Cloudflare +
   Traefik + nginx). With the wrong value, friends behind one
   address share limits (too low) or a forger can pick their address (too high).

## Online play-test

1. **Matchmaking errors: switch Colyseus to standard HTTP statuses?** Decided: yes
   (`standardHttpStatus = true`). Colyseus 0.18 sends refusals as 520–526, which Cloudflare treats
   as its own errors when the proxy (orange cloud) is on; the web client's SDK (0.18.10) already
   reads the code from the body, and Colyseus 1.0 makes this the only behaviour. Players see the
   same messages as before.
2. **Laptop windows (1200–1399 px wide, ≤ 820 px tall): what gives way for the log and chat?**
   Decided: the player cards drop their second line ("N properties, worth $X") and the bank line,
   and the title shrinks. Cash, status, clock and connection stay on the cards; the net worth is
   still in the results and the tile details. The alternative (tabs for players/log) is a bigger
   change than the bug needed.
3. **Protocol additions for I-019 to I-021 (proposal 0004 is approved).** Decided: done as
   backward-compatible additions without editing the proposal: optional `recent` and `stats` on
   snapshots/updates, and the kick close code renumbered to 4013 (the issue asked for that). Notes
   in `docs/progress/online-playtest.md`. Say if you want them written into 0004 itself.
4. **How far may an online screen lag behind the server (I-022)?** Decided: 4 s of queued
   animation at Normal speed (6 s at Relaxed, about 2 s at Fast); beyond that the oldest steps are
   played instantly. Bots act every 800 ms, so without slack every move was cut short.

## Japan map

1. **Which cities?** Decided: the best-known city per region, priced so the famous ones are
   dearest: Osaka and Tokyo top, Kyoto leads Kansai, Yokohama leads Kanto, Nagoya leads Chubu,
   Sapporo leads Hokkaido. Okinawa (Naha) joins Kyushu, as in Japan's official regions.
2. **Long names on tablet boards:** Matsuyama, Hiroshima and Shin-Osaka don't fit the left column
   at 768–900 px. Decided: reorder groups and stations so they sit on the bottom row, instead of
   abbreviating city names.
3. **Theme:** a snow-capped volcano with a pagoda and a gate, and a blue wave-scale frame, in the
   style of the other two maps. Easy to restyle in `apps/web/src/screen/theme.ts` if you prefer.
