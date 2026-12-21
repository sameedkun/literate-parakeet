# Polish milestone: small decisions

Each thread appends what it decided on its own, so the user can review it in one place.

## Thread 1: fixes and room lifecycle (2026-12-21)

- **Room link previews are the same for every room.** WhatsApp reads the HTML without running the
  app, so a per-room card ("Hana invites you to room K7QM2D") would need the server to render the
  page. Decided: one static card for now; revisit if wanted.
- **Quit = resign, then leave.** No "resign and keep watching" online; the old Resign menu item is
  folded into Quit. A player who quit can still open the link and watch their seat (bankrupt).
- **Rematch skips the ready check** (everyone just played together) and keeps the settings; to
  change board or rules the host uses Back to the lobby.
- **Back to the lobby keeps** connected players, players within their seat hold, and bots; players
  who left or were removed lose their seat (removed players stay banned).
- **Host ends the game** with the engine's existing early end (`endByTimeLimit`, richest wins) and a
  room flag so the results say "The host ended the game". No engine change.
- **Pause with no person connected already existed** (since the server PR); it now has real-client
  tests for "all leave → no bot actions → room closes" and "all drop → paused through the bot
  takeover → a return resumes". Default close stays 30 minutes (`PAUSED_CLOSE_MINUTES`).
- **A finished room closes once everyone has left** (before: always 10 minutes).
- **Invite key field**: shown only when the server says a key is required, or after a create was
  refused for the key (older servers without `/info`). A saved key isn't sent when the field is
  hidden.
- **Icon**: a tilted yellow tile with a white "W" in the ink-outline style of the logo; no badge dot
  (it read as a notification). Favicon is the tile without the sky background.
- **Code names stay `estates`** (packages, storage keys, room name) so nothing installed breaks.
