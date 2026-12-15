/**
 * Writes the saved-game compatibility fixtures for the current ENGINE_VERSION
 * (fixtures/saved-games/v<version>-<name>.json). Existing files are never overwritten: a fixture
 * records what an engine version produced, and later engines must keep replaying it.
 *   pnpm --filter @game/engine gen:fixtures
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { estates, type ActionEnvelope, type GameSetup } from "../src/index";

type Setup = GameSetup<estates.GameConfig>;
type Envelope = ActionEnvelope<estates.EstatesAction>;

const dir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/saved-games");

/** Plays a game with the bots (people's seats too), as the app's host does. */
function play(setup: Setup, stop: (log: Envelope[], s: estates.EstatesState) => boolean) {
  const created = estates.setup(setup);
  if (!created.ok) throw new Error(created.error.message);
  let s = created.value;
  const memories = estates.initialBotMemories(setup);
  const log: Envelope[] = [];
  while (!s.result && !stop(log, s)) {
    const who = estates.pending(s);
    if (!who) throw new Error("nobody to act");
    const actor = who.actors[1] ?? who.actors[0] ?? "";
    const memory = memories.get(actor);
    const legal = estates.getLegalActions(s, actor);
    const action = estates.chooseAction(estates.playerView(s, actor), legal, actor, memory);
    const r = estates.applyAction(s, { actor, action });
    if (!r.ok) throw new Error(r.error.code);
    if (memory) memories.set(actor, estates.observeBotMemory(memory, s, { actor, action }));
    log.push({ actor, action });
    s = r.value.state;
  }
  return { log, state: s };
}

function seatsFor(n: number, humans: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    isBot: i >= humans,
  }));
}

const fixtures: {
  name: string;
  description: string;
  setup: Setup;
  stop: Parameters<typeof play>[1];
}[] = [
  {
    name: "classic-3p-refused-offer",
    description:
      "Classic, one person and two bots; saved right after the person refused a bot's offer (I-014).",
    setup: {
      config: estates.configFromPreset("classic", { mapId: "classic" }),
      seed: "restore-1",
      seats: seatsFor(3, 1),
    },
    stop: (log) => {
      const last = log.at(-1);
      return last?.actor === "p1" && last.action.type === "rejectTrade";
    },
  },
  {
    name: "pakistan-quick-4p-midgame",
    description: "Pakistan board, Quick preset (speed die), four bots, saved mid-game.",
    setup: {
      config: estates.configFromPreset("quick", { mapId: "pakistan" }),
      seed: "fixture-quick-4",
      seats: seatsFor(4, 0),
    },
    stop: (log) => log.length >= 600,
  },
  {
    name: "classic-2p-finished",
    description: "Classic, two people (played by the bot), a finished game.",
    setup: {
      config: estates.configFromPreset("classic", { mapId: "classic" }),
      seed: "fixture-finished-2",
      seats: seatsFor(2, 2),
    },
    stop: () => false,
  },
];

mkdirSync(dir, { recursive: true });
for (const f of fixtures) {
  const file = join(dir, `v${estates.ENGINE_VERSION}-${f.name}.json`);
  if (existsSync(file)) {
    console.log(`kept ${file}`);
    continue;
  }
  const { log, state } = play(f.setup, f.stop);
  // One action per line keeps the files reviewable.
  const body = [
    "{",
    `  "engineVersion": ${estates.ENGINE_VERSION},`,
    `  "description": ${JSON.stringify(f.description)},`,
    `  "setup": ${JSON.stringify(f.setup)},`,
    `  "expected": ${JSON.stringify(estates.replaySummary(state))},`,
    `  "log": [`,
    log.map((e) => `    ${JSON.stringify(e)}`).join(",\n"),
    "  ]",
    "}",
    "",
  ].join("\n");
  writeFileSync(file, body);
  console.log(
    `wrote ${file} (${log.length} actions, ${state.result ? "finished" : "in progress"})`,
  );
}
