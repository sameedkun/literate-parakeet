import type { estates } from "@game/engine";

export interface Hint {
  id: string;
  text: string;
}

/**
 * First-game hints: a short tip the first time each kind of move comes up for a human. Returns
 * the first unseen one that applies to what the player can do right now, or null.
 */
export function nextHint(
  legal: readonly estates.LegalAction[],
  seen: readonly string[],
  ctx: { jailed: boolean; shortcuts: boolean },
): Hint | null {
  const has = (type: estates.LegalAction["type"]) => legal.some((l) => l.type === type);
  /** " (R)" when single-key shortcuts are on, so the tip names the key. */
  const key = (k: string) => (ctx.shortcuts ? ` (${k})` : "");
  const candidates: (Hint | null)[] = [
    has("roll") && ctx.jailed
      ? {
          id: "jail",
          text: `You're in jail. Roll for doubles to get out, or pay the fine (or use a jail card, if you have one). After a few failed tries the fine is taken for you.`,
        }
      : null,
    has("roll")
      ? {
          id: "roll",
          text: `It's your turn: roll the dice to move along the board${key("R")}. Rolling doubles gives you another turn.`,
        }
      : null,
    has("buy")
      ? {
          id: "buy",
          text: `You landed on a lot nobody owns. Buy it to collect rent from anyone who lands here later${key("B")}. If you pass, it goes to auction${key("A")}.`,
        }
      : null,
    has("bid")
      ? {
          id: "bid",
          text: "Auction: everyone bids in turn. Raise the bid or pass. The highest bid buys the lot.",
        }
      : null,
    has("build")
      ? {
          id: "build",
          text: `You own a full colour set, so you can build houses on it${key("M")}. Buildings raise the rent a lot.`,
        }
      : null,
    has("proposeTrade")
      ? {
          id: "trade",
          text: `You can offer a trade to another player${key("T")}: lots, cash or jail cards. A trade that completes a colour set is worth a lot.`,
        }
      : null,
    has("acceptTrade")
      ? {
          id: "offer",
          text: "Someone offered you a trade. Accept it, reject it, or counter with your own offer.",
        }
      : null,
    has("endTurn") && !has("roll")
      ? {
          id: "end",
          text: `Nothing left to do? End your turn${key("E")}. Until then you can still trade or manage your lots.`,
        }
      : null,
  ];
  return candidates.find((h): h is Hint => !!h && !seen.includes(h.id)) ?? null;
}
