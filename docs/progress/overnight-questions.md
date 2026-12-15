# Overnight questions decided for you (2026-12-15)

Each entry: the question, what was decided, and how to change it.

## Server protection limits

1. **Disk cap: what happens when a game is over the cap?** Decided: the game keeps playing and
   just stops being saved (logged once); its last save that fit stays on disk as an earlier restore
   point. The alternative, ending or refusing the game, would punish players for a limit they
   can't see. Defaults: 1 MB per game (a full 4-player game is ~41 KB) and 200 MB total (200 rooms ×
   1 MB). Change with `MAX_SAVED_GAME_KB` / `MAX_DATA_MB`.
2. **Matchmaking rate limit: a new knob or the existing one?** Decided: reuse `JOINS_PER_MINUTE`
   (30) and apply it to every matchmaking HTTP request, failed ones included, instead of only
   joins that reach a room. One setting, and it now also slows down invite-key guessing.
3. **Cloudflare proxy (orange cloud):** if you turn it on, set `TRUSTED_PROXY_HOPS=3` (Cloudflare +
   Traefik + nginx); otherwise leave the default 2. With the wrong value, friends behind one
   address share limits (too low) or a forger can pick their address (too high).
