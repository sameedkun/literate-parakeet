# Polish milestone: small decisions

Decisions made without asking (per the milestone brief). Newest last; each says which thread.

- **Thread 2, dark mode default:** "System" is the default, so phones in dark mode get dark
  straight away; Light/Dark override it on this device.
- **Thread 2, dark palette:** night version of the same playful look, not a new style:
  deep indigo page, lavender outlines, near-black hard shadows, the same yellow primary button
  and player colours. Map centres get night art (lit windows).
- **Thread 2, text on colour bands:** chosen per colour (ink or white, whichever contrasts
  more) instead of always ink, which failed AA on the darker groups in both modes.
- **Thread 3, public trades without an engine change:** the history is built from the existing
  trade events (client side, and on the server for snapshots), not stored in game state.
- **Thread 3, offer pop-up:** opens by itself for an offer to you, with "Decide later" to close it
  (the offer stays in the action panel). No pop-up for offers between other players; those go to
  the feed and log.
- **Thread 3, reactions:** 8 emojis 👍 😂 😮 😭 😡 🎉 🤝 🔥; 4 per 8 s per player, extras dropped
  without an error; not kept in history or saved; muting a player hides their reactions too.
- **Thread 3, preset chat lines:** Nice!, Noooo, Trade?, Good luck!, Well played, Hurry up!.
- **Thread 3, alerts:** sound on and notifications off by default (notifications need the
  browser's permission, asked only when switched on); the title flashes only while the tab is
  hidden or unfocused. Online only: local pass-and-play has the handover screen.
