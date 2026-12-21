import { estates } from "@game/engine";
import { deckName, money } from "../game/format";
import { tileLabel } from "../game/labels";
import { playerColor } from "./theme";
import "./inspector.css";

/** Everything about one tile: what it costs, what it earns, who owns it. */
export function Inspector({ state, tile }: { state: estates.EstatesState; tile: number }) {
  const map = state.config.map;
  const t = map.tiles[tile];
  if (!t) return null;
  const ps = state.properties[tile];
  const owner = ps?.owner ? state.players.find((p) => p.id === ps.owner) : undefined;
  const group = t.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
  const here = state.players.filter((p) => p.status === "active" && p.position === tile);
  return (
    <section className="inspector" aria-label={`About ${t.name}`}>
      <header
        className="inspector-head"
        style={{ "--line": group?.color ?? "var(--ink)" } as React.CSSProperties}
      >
        <h2 className="inspector-name">{t.name}</h2>
        <p className="inspector-kind">
          {kindLine(state, t)}
          <span className="inspector-label" title="Shown on small boards">
            {tileLabel(t)}
          </span>
        </p>
      </header>
      {estates.isBuyableTile(t) && (
        <>
          <dl className="facts">
            <dt>Price</dt>
            <dd className="num">{money(state, t.price)}</dd>
            <dt>Mortgage value</dt>
            <dd className="num">{money(state, estates.mortgageValue(t))}</dd>
            {group && (
              <>
                <dt>House</dt>
                <dd className="num">{money(state, group.houseCost)}</dd>
              </>
            )}
            <dt>Owner</dt>
            <dd>
              {owner ? (
                <span
                  className="owner-name"
                  style={{ "--who": playerColor(state.players, owner.id) } as React.CSSProperties}
                >
                  {owner.name}
                </span>
              ) : (
                "For sale"
              )}
              {ps?.mortgaged ? ", mortgaged" : ""}
            </dd>
          </dl>
          <table className="rents">
            <caption>Rent</caption>
            <tbody>
              {rentRows(state, t).map(([label, amount], i) => (
                <tr key={label} className={isCurrentRow(state, tile, t, i) ? "now" : ""}>
                  <th scope="row">{label}</th>
                  <td className="num">{amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {here.length > 0 && (
        <p className="inspector-here">Here now: {here.map((p) => p.name).join(", ")}</p>
      )}
    </section>
  );
}

function kindLine(state: estates.EstatesState, t: estates.TileDef): string {
  const map = state.config.map;
  switch (t.kind) {
    case "property":
      return map.groups.find((g) => g.id === t.group)?.name ?? "";
    case "transit":
      return "Station";
    case "utility":
      return "Utility";
    case "go":
      return `Collect ${money(state, state.config.rules.goSalary)} each time you pass.`;
    case "tax":
      return `Pay ${money(state, t.amount)}.`;
    case "card":
      return `Draw a ${deckName(state, t.deck)} card.`;
    case "jail":
      return "Just visiting, unless you've been sent here.";
    case "goToJail":
      return "Go straight to jail.";
    case "freeParking":
      return state.config.rules.freeParkingJackpot
        ? `Collect the pot (${money(state, state.pot)}).`
        : "A free rest.";
  }
}

function rentRows(state: estates.EstatesState, t: estates.BuyableTile): [string, string][] {
  if (t.kind === "property") {
    const labels = [
      "Rent",
      "With 1 house",
      "With 2 houses",
      "With 3 houses",
      "With 4 houses",
      "With a hotel",
    ];
    return t.rent.map((r, i) => [labels[i] as string, money(state, r)]);
  }
  if (t.kind === "transit") {
    return t.rent.map((r, i) => [
      i === 0 ? "Own 1 station" : `Own ${i + 1} stations`,
      money(state, r),
    ]);
  }
  return t.diceMultiplier.map((m, i) => [
    i === 0 ? "Own 1 utility" : `Own ${i + 1} utilities`,
    `${m} × the dice`,
  ]);
}

function isCurrentRow(
  state: estates.EstatesState,
  tile: number,
  t: estates.BuyableTile,
  row: number,
): boolean {
  const ps = state.properties[tile];
  if (!ps?.owner) return false;
  if (t.kind === "property") return ps.buildings === row;
  return estates.countOwnedOfKind(state, ps.owner, t.kind) - 1 === row;
}
