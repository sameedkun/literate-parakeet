import type { GameModule } from "../../core/game-module";
import { applyAction } from "./apply";
import { getLegalActions } from "./legal";
import { pending } from "./pending";
import { setup } from "./setup";
import type { EstatesAction, LegalAction } from "./types/actions";
import type { EstatesErrorCode } from "./types/errors";
import type { EstatesEvent } from "./types/events";
import type { EstatesState, GameConfig } from "./types/state";
import { playerView, type EstatesView } from "./view";

export const estatesModule: GameModule<
  GameConfig,
  EstatesState,
  EstatesAction,
  EstatesEvent,
  EstatesView,
  LegalAction,
  EstatesErrorCode
> = {
  id: "estates",
  setup,
  applyAction,
  getLegalActions,
  playerView,
  isOver: (state) => state.result,
  pending,
};

export { applyAction, getLegalActions, pending, playerView, setup };
export * from "./board";
export * from "./config/rules";
export * from "./config/presets";
export * from "./maps";
export type * from "./types/actions";
export type * from "./types/events";
export type * from "./types/state";
export type { EstatesError, EstatesErrorCode } from "./types/errors";
export type { EstatesView } from "./view";
export { BOT_PROFILES, chooseAction, DEFAULT_PROFILE, profileFor } from "./bot/heuristic";
export type { BotProfile } from "./bot/heuristic";
export {
  botMemoriesFromLog,
  HUMAN_OFFER_EVERY,
  humanSeats,
  initialBotMemories,
  newBotMemory,
  observeBotMemory,
} from "./bot/memory";
export type { BotMemory } from "./bot/memory";
export { checkInvariants } from "./invariants";
export { transferInterest } from "./mechanics/building";
export { MAX_OFFERS_PER_TURN } from "./mechanics/trade";
export { replay, runBotGame, sampleLegal } from "./sim/run-game";
export type { Failure, RunOptions, RunResult } from "./sim/run-game";
export { ENGINE_VERSION, replaySummary, restoreSavedGame } from "./saved-game";
export type { RestoreResult, SavedGame } from "./saved-game";
