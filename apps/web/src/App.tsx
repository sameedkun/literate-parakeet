import { ENGINE_API_VERSION } from "@game/engine";

export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", maxWidth: 640 }}>
      <h1>Board Game Platform</h1>
      <p>
        Scaffold is running. The Phase 1 debug viewer (seeded bot-vs-bot games you can step through)
        will replace this page.
      </p>
      <p>
        <small>Engine API version: {ENGINE_API_VERSION}</small>
      </p>
    </main>
  );
}
