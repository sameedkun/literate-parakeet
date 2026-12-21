# Trades and social (polish milestone, thread 3)

## 2026-12-21

**Done**

- **Trades are public.** Every offer, counter, accept, turn-down and withdrawal is in a trade
  history: a fold over the game's events (`foldTrades` in `apps/server/src/protocol/trades.ts`,
  shared by the server and the web app). No engine change was needed: `tradeProposed` already
  carries the whole offer and the view never hid trades.
  - Log lines now say the terms: "Ana offered Bilal Mill Lane for $120.", "Bilal accepted Ana's
    trade: …", "Bilal countered, offering …" (the separate "made a counter-offer" line is gone).
  - A **Trades** tab next to "What happened" (local and online; a Trades button under the board
    on phones and mid widths) lists every trade newest first: who → who, round, outcome, what each
    side gives. Open offers show as a badge on the tab.
  - Online, `GameSnapshot.trades` (optional) carries the history so a reload or second device has
    the full feed; updates are folded on the client.
- **Offer pop-up** (`screen/OfferDialog.tsx`): an offer to the player at this device opens over
  the board with what they get and give (lots with colour bands, mortgaged marked), the set notes
  ("Completes your Riverside set"), the reply timer online, and Accept / Counter / Turn it down.
  "Decide later" closes it; the offer stays in the action panel. Pass-and-play: it opens after the
  handover screen. Counter opens the trade dialog pre-filled (as before).
- **Reactions (online):** 8 emojis (`REACTIONS` in the protocol), `chat:react` → `chat:reaction`
  to everyone in the room (mutes honoured, seated players only, not stored). Rate limit 4 per 8 s
  per guest; extra ones are dropped silently; the buttons also cool down 0.6 s. They float up from
  the sender's player card (fade in place with reduced motion). Desktop: a row under the players
  (in the chat on short laptop screens); phones: a 😀 button with a tray.
- **Preset chat lines:** Nice!, Noooo, Trade?, Good luck!, Well played, Hurry up! (one sideways-
  scrolling row above the message box; ordinary chat messages, so the chat limit applies).
- **Your-turn alerts (online):** a synthesized two-note chime (Web Audio, no file), the tab title
  flashing "● Your turn" while the tab is hidden or unfocused, and an optional browser notification
  when the tab is hidden. Once per turn, per offer, per auction/other phase, not after each of your
  own moves (`alertFor` in `online/turn-alerts.ts`).
- **Settings → Online games:** sound for your turn (on), background notifications (off; asks the
  browser), quick reactions (on; off hides others' and your buttons).

**Tests:** server: reaction relay (limit, mutes, unknown emoji), trade history in snapshots,
`foldTrades`. Web: trade history + log lines in a local game and after replay, online store
updates/snapshots, `alertFor`. E2E: trades (feed tab, pop-up, counter), phone pop-up fits;
`play.ts` now answers offers in the pop-up.

**Notes for other threads**

- Thread 4 (sound): fold `playChime` into the sound system's "alerts" category and its volume;
  `turnSound` can become that category's switch.
- Protocol additions (`chat:react`, `chat:reaction`, `GameSnapshot.trades`) are optional and
  backwards compatible; not yet written into proposal 0004 (like PR 25's additions).
