# Sounds: sources and licences

Every sound in WayPlay is **synthesized in the browser with the Web Audio API** at the moment it
plays (`apps/web/src/app/sound.ts`). There are no audio files: nothing is downloaded, the sounds
work offline in the installed app, and the bundle grows by a few kilobytes of code only.

- **Source:** written for this project (oscillators, filtered white noise and volume envelopes).
- **Licence:** the project's own code. No third-party recordings, samples or sound packs are used,
  so there are no attribution or licence terms to track.

| Sound        | Category           | Made of                                            |
| ------------ | ------------------ | -------------------------------------------------- |
| Dice roll    | Dice and moves     | Six short band-passed noise clicks, then two thuds |
| Token step   | Dice and moves     | A soft triangle "tap" per tile                     |
| Doubles      | Dice and moves     | Quick rising arpeggio with a high shimmer          |
| Buy          | Money              | Register drawer noise and two coin "tings"         |
| Rent         | Money              | Four coin tings                                    |
| Pay the bank | Money              | Two falling coin tings                             |
| Salary       | Money              | Rising five-note run and a coin                    |
| Build/hotel  | Money              | A rising "pop" (two for a hotel); selling falls    |
| Mortgage     | Money              | Low thud with a slap (rubber stamp)                |
| Trade deal   | Money              | Two bell notes                                     |
| Card         | Cards and events   | Rising noise swish and a soft note                 |
| Jail         | Cards and events   | Low sawtooth clang with a metallic rattle          |
| Out of jail  | Cards and events   | Two key clicks and a rising three-note lift        |
| Auction won  | Cards and events   | Two wooden gavel knocks and a bright fifth         |
| Bankruptcy   | Cards and events   | Short "sad trombone" (four falling notes)          |
| Winning      | Cards and events   | Short fanfare with a shimmer                       |
| Your turn    | Alerts             | Two rising sine notes                              |
| Trade offer  | Alerts             | "Ding-dong"                                        |
| Chat         | Chat and reactions | A short rising blip                                |
| Reaction     | Chat and reactions | A quick upward chirp                               |
| Button click | Button clicks      | A very short, quiet tick                           |

Settings → Sound has the master volume, sound on/off and the six categories; the game screen's
top bar has a mute button. Browsers allow audio only after the first tap or key press, so until
then nothing plays and the mute button shows sound as off.
