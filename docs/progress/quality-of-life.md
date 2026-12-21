# Quality of life (Thread 5)

Web only; no engine or server changes.

## Added

- **How to play** (`/how-to-play`, linked from Home and the in-game Help sheet): the rules in plain
  words for the chosen board and preset, generated from the same rule config the engine uses
  (`game/howto.ts`, tested).
- **First-game hints** (`game/hints.ts`): a dismissible tip the first time each kind of move comes
  up; Settings can turn them off or show them again.
- **Player cards:** net worth on phone chips too (desktop already had it). Clicking a player opens
  "Who owns what" at them.
- **End-of-game screen:** net-worth-by-round line chart and awards (biggest landlord, rent
  collector, most rent paid, longest in jail, luckiest roller, deal maker), local and online.
- **Remember last settings + Play again** (`app/last-game.ts`): Setup starts from the last game;
  Home has "Play again" with a one-line summary.
- **Online lobby:** Share button (Web Share API where available) and a QR code for the invite link.
- **Help sheet:** `?` key or the Help button; all keyboard shortcuts.

## Extras (not in the brief)

Net worth on phone chips; hints can be reset from Settings; a "Deal maker" award; the Settings
shortcut text now mentions `?`.

## Not done

Online games keep no full history on the client, so the online chart only covers the rounds the
screen saw, and the doubles and trades awards are local only. A server-sent history would fix it
(see the question log).
