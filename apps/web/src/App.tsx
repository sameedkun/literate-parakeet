import { estates } from "@game/engine";

export function App() {
  const maps = Object.values(estates.BUILT_IN_MAPS);
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", maxWidth: 640 }}>
      <h1>Board Game Platform</h1>
      <p>
        The engine is under construction. The Phase 1 debug viewer (seeded bot-vs-bot games you can
        step through) will replace this page.
      </p>
      <p>Maps loaded: {maps.map((m) => `${m.name} (${m.tiles.length} tiles)`).join(", ")}</p>
    </main>
  );
}
