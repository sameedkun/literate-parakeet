# Polish milestone: small decisions

Decisions made without asking (per the milestone brief). Newest last; each says which thread.

- **Thread 2, dark mode default:** "System" is the default, so phones in dark mode get dark
  straight away; Light/Dark override it on this device.
- **Thread 2, dark palette:** night version of the same playful look, not a new style:
  deep indigo page, lavender outlines, near-black hard shadows, the same yellow primary button
  and player colours. Map centres get night art (lit windows).
- **Thread 2, text on colour bands:** chosen per colour (ink or white, whichever contrasts
  more) instead of always ink, which failed AA on the darker groups in both modes.
- **Thread 1, room link previews are the same for every room:** WhatsApp reads the HTML without running the
  app, so a per-room card ("Hana invites you to room K7QM2D") would need the server to render the
  page. Decided: one static card for now; revisit if wanted.
- **Thread 1, quit = resign, then leave:** no "resign and keep watching" online; the old Resign menu item is
  folded into Quit. A player who quit can still open the link and watch their seat (bankrupt).
- **Thread 1, rematch:** skips the ready check (everyone just played together) and keeps the settings; to
  change board or rules the host uses Back to the lobby.
- **Thread 1, back to the lobby:** keeps connected players, players within their seat hold, and bots; players
  who left or were removed lose their seat (removed players stay banned).
- **Thread 1, host ends the game:** uses the engine's existing early end (`endByTimeLimit`, richest wins) and a
  room flag so the results say "The host ended the game". No engine change.
- **Thread 1, pause with no person connected:** already existed (since the server PR); it now has real-client
  tests for "all leave → no bot actions → room closes" and "all drop → paused through the bot
  takeover → a return resumes". Default close stays 30 minutes (`PAUSED_CLOSE_MINUTES`).
- **Thread 1, finished rooms:** close once everyone has left (before: always after 10 minutes).
- **Thread 1, invite key field:** shown only when the server says a key is required, or after a create was
  refused for the key (older servers without `/info`). A saved key isn't sent when the field is
  hidden.
- **Thread 1, icon:** a tilted yellow tile with a white "W" in the ink-outline style of the logo; no badge dot
  (it read as a notification). Favicon is the tile without the sky background.
- **Thread 1, code names:** stay `estates` (packages, storage keys, room name) so nothing installed breaks.
- **Thread 2, where "Who owns what" lives:** a button on phones; on larger screens a click on
  a player's card (or the O key) instead of another button, because the 1366×650 side column
  has no room for one more row (the laptop e2e caught it). Thread 5's "click a player to see
  their properties" can build on this.
- **Thread 2, tile labels:** uppercase, 2–5 letters, city codes where people know them (LHR,
  KHI, ISB, DGK, NRT). Card tiles repeat their deck's label (FUND, QSMT, KUJI); Go To Jail is
  "JAIL!" to tell it from Jail. Narrow side tiles on phones show 5-letter labels quite small;
  zoom covers that.
- **Thread 2, double-tap delay:** a tap on a tile opens its card after 300 ms (to tell it from a
  double tap). Only on touch, only for tiles.
- **Thread 5, QR code:** added `qrcode-generator` (MIT, ~20 kB, no dependencies) to `apps/web`
  and drew the code as one SVG path. Writing a QR encoder ourselves is not worth the risk; this is
  a library, not a framework or service. Always black on white so phone cameras read it in dark mode.
- **Thread 5, end-of-game chart and awards:** derived in the browser (`game/insights.ts`) by
  replaying the action log, so no server or engine change. Online, the client has no full log
  (only recent events), so the chart is sampled live per round on that screen and says so when the
  screen joined late. Awards online use the server's stats plus the final state, so "Luckiest
  roller" (doubles) and "Deal maker" only appear in local games.
- **Thread 5, "Remember last settings":** local games only (board, rules, players, bot levels,
  colours), in `localStorage` under `estates.lastGame`; Setup starts from it and Home gets a "Play
  again" button that starts straight away with a new seed. Online room settings live on the server
  per room and the lobby already keeps them across rematches, so nothing to add there.
- **Thread 5, hints:** one tip per kind of move (roll, jail, buy, auction, build, trade, offer,
  end turn), shown once per device, with "Got it" and "Turn off hints"; Settings can switch them
  back on and reset them. Only human turns, never while watching bots.
- **Thread 5, player card:** the desktop card already showed net worth, lot count and jail cards,
  and a click already opened "Who owns what" at that player (Thread 2). Added net worth to the
  phone chips only.
- **Thread 5, help:** a Help button next to Menu and the `?` key open a sheet with the shortcuts
  and a link to How to play (new tab, so the running game is not left).
