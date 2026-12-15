import { Mockup, type Direction } from "./Mockup";
import "./base.css";
import "./dir-a.css";
import "./dir-b.css";
import "./dir-c.css";

/**
 * Dev-only design review: /design/a, /design/b, /design/c render the same frozen mid-game
 * position in each visual direction. Add ?map=pakistan for the Pakistan board.
 */
export function DesignPage({ dir }: { dir: string }) {
  const map =
    new URLSearchParams(window.location.search).get("map") === "pakistan" ? "pakistan" : "classic";
  if (dir === "a" || dir === "b" || dir === "c")
    return <Mockup dir={dir as Direction} mapId={map} />;
  return (
    <main style={{ padding: 24 }}>
      <h1>Visual directions</h1>
      <ul>
        {(["a", "b", "c"] as const).map((d) => (
          <li key={d}>
            <a href={`/design/${d}`}>Direction {d.toUpperCase()}</a> (
            <a href={`/design/${d}?map=pakistan`}>Pakistan</a>)
          </li>
        ))}
      </ul>
    </main>
  );
}
