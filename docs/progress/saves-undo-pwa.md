# Saved games, undo and the offline PWA (Phase 2 M3 + the PWA part of M6)

## 2026-12-15

**Done**

- **Bot memory from the action log (I-014).** `packages/engine/src/games/estates/bot/memory.ts`:
  `observeBotMemory(memory, before, envelope)` folds one applied action into its actor's memory;
  `botMemoriesFromLog(setup, log)` rebuilds every player's memory from a log. The heuristic bot now
  only reads its memory; the simulator and the web store fold actions in after applying them.
  Bot behaviour is unchanged: the logs of 150 seeded bot games and 80 games with a "human" seat
  hash identically before and after the refactor.
- **Saved games in the engine.** `ENGINE_VERSION = 1`, `SavedGame`, `restoreSavedGame` (refuses
  another version, reports the action a broken log fails at), `replaySummary`.
- **Compatibility fixtures.** `packages/engine/fixtures/saved-games/v1-*.json` (3 games: a refused
  bot offer, Quick + speed die on Pakistan mid-game, a finished 2-player game), written by
  `pnpm --filter @game/engine gen:fixtures`, which never overwrites. The test replays every fixture
  of the current version to its recorded summary and expects older versions to be refused.
- **Web: autosave and Continue.** One autosave slot in IndexedDB (`apps/web/src/app/saves.ts`),
  written after every action (coalesced, never overlapping), deleted when the game ends or is ended
  from the menu. Home shows **Continue game** (map, round, players, when saved); an incompatible
  save offers **Download game file** and **Delete**. A reload, or Back then Forward, on `/game`
  continues the save. Menu: **Save and exit**. With storage blocked: a banner, and the old leave
  confirmation (only then). Error boundary per proposal §7.
- **Undo** (proposal §9): the acting human's latest build, sale, mortgage or pay-off, by replaying
  the log without it. In the action panel and the Manage sheet; never after a roll, purchase,
  auction or trade, or once anyone else acted.
- **PWA.** vite-plugin-pwa (as proposal 0002 §6 specifies): manifest, icons
  (`apps/web/public/icon.svg` → PNGs via `pnpm --filter @game/web gen:icons`), precache of the
  whole app (woff2 fonts only), SPA navigation fallback. **Install the app** on Home (browser prompt
  on Chromium/Android, a Share-sheet hint on iOS). A downloaded update is offered as **Restart to
  update** on Home and the game-over screen only.
- **Server (merged meanwhile):** `GameHost` now folds every applied action into the bots' memory
  and rebuilds it when restoring a room from `DATA_DIR` (closes I-015), with a test that a restored
  game's bots play on exactly as the uninterrupted game (it fails without the rebuild).
- **Tests.** Engine: fixture replay, memory-fold equality, restored bots move as the uninterrupted
  game, a refused offer isn't repeated after a restore (and is repeated with lost memory, so the
  test can fail). Web: restore rebuilds board and log and plays on identically; I-014 through the
  store; undo; autosaver. E2E: undo + reload + Save and exit + Continue + ending deletes the save;
  Back/Forward; storage blocked; and the **offline acceptance test** (production build, service
  worker, a whole game played offline including a reload).

**Not done / follow-ups**

- I-018: the one-time install nudge, Settings, and the manual airplane-mode check on a real phone.
- I-017 (found while testing undo): the shown state is an old committed state changed in place.
- No PR preview URL yet: preview deploys are another thread's work.
