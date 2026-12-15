import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { describeEvent } from "../describe";
import { applyEvent, cloneForDisplay } from "../display";
import { setupFor } from "../store";

/** The log lines for one action, built the way the store builds them (describe, then apply). */
function logFor(s: estates.EstatesState, actor: string, action: estates.EstatesAction): string[] {
  const r = estates.applyAction(s, { actor, action });
  if (!r.ok) throw new Error(r.error.message);
  const d = cloneForDisplay(s);
  const lines: string[] = [];
  for (const e of r.value.events) {
    const line = describeEvent(d, e);
    if (line) lines.push(line.text);
    applyEvent(d, e);
  }
  return lines;
}

/** A game where the turn player owns a house on one lot and a mortgaged lot. */
function withHoldings() {
  const created = estates.setup(
    setupFor({ seed: "log", players: 3, mapId: "classic", presetId: "classic" }),
  );
  if (!created.ok) throw new Error(created.error.message);
  const s = structuredClone(created.value);
  const me = s.turn.player;
  const tiles = s.config.map.tiles;
  const lot = (id: string) => tiles.findIndex((t) => "id" in t && t.id === id);
  const built = s.properties[lot("mill-lane")];
  const mortgaged = s.properties[lot("corn-exchange")];
  if (!built || !mortgaged) throw new Error("lots not found");
  Object.assign(built, { owner: me, buildings: 1 });
  Object.assign(mortgaged, { owner: me, mortgaged: true });
  return { s, me, name: s.players.find((p) => p.id === me)?.name ?? me };
}

describe("log wording", () => {
  it("a resignation reads as one line, without the payment and bankruptcy that carry it out", () => {
    const { s, me, name } = withHoldings();
    const lines = logFor(s, me, { type: "resign" });
    expect(lines).toContain(`${name} resigned.`);
    expect(lines.join(" ")).not.toMatch(/paid the bank|went bankrupt|sold a house|buildings on/);
  });

  it("a mortgaged lot going back to the bank says so, not that its mortgage was paid off", () => {
    const { s, me } = withHoldings();
    const lines = logFor(s, me, { type: "resign" });
    expect(lines).toContain("Corn Exchange went back to the bank (unmortgaged).");
    expect(lines).toContain("Mill Lane went back to the bank.");
    expect(lines.join(" ")).not.toContain("paid off the mortgage");
  });
});
