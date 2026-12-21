# Juice: moments, sound and haptics (polish milestone, thread 4)

## Done

- **Moments** (proposal 0003, direction C): `game/moments.ts` turns events into moments (pure,
  tested); the store records them with a `live` flag (only steps played as they happen, never a
  catch-up, Skip, replay, undo or Instant speed); `screen/Moments.tsx` shows them over the board and
  plays their sounds. Buying (tile pop + confetti), rent (coins fly payer → owner, amount bubbles at
  the tile), passing Start (+salary burst with rays), doubles (word + confetti over the dice), jail
  (bars slam over the cell, the card shakes), out of jail (bars lift), card draw (existing flip +
  swish), houses/hotel (pop), mortgage (stamp), auction won (SOLD stamp + gavel), bankruptcy (card
  wobbles, tiles flip back), winning (trophy card, confetti storm, winner's piece dancing, "See the
  standings").
- **Reduced motion:** still labels for the same moments (no confetti, coins, slams or shakes).
- **Skip animation** cuts the moments short (`momentCut`).
- **Sound:** `app/sound.ts`, all synthesized (docs/sounds.md). Master volume, mute button in the
  game screen's top bar, six categories. Locked (silent, shown as off) until the browser allows
  audio after the first tap. Your-turn and trade-offer chimes (online alerts from PR 30, and local
  games) are the "Alerts" category; chat messages and reactions are "Chat and reactions".
- **Haptics:** `app/haptics.ts`: your turn, rent you pay, you go to jail; Settings toggle.
- **Dev preview:** in `pnpm dev`, `window.wayplayMoment({ kind: "sold", player: "p1", tile: 3 })`
  shows any moment on demand.

## Open

- [REVIEW] the user checks the feel (recordings, light and dark) before more polish.
