import { lazy, Suspense } from "react";

const GameScreen = lazy(() =>
  import("./screen/GameScreen").then((m) => ({ default: m.GameScreen })),
);

// The debug viewer exists only in development builds; production builds drop this import.
const DebugViewer = import.meta.env.DEV
  ? lazy(() => import("./debug/DebugViewer").then((m) => ({ default: m.DebugViewer })))
  : null;

/** Routes: the game screen; in development also /debug. */
export function App() {
  const path = window.location.pathname.replace(/\/+$/, "");
  const page = path === "/debug" && DebugViewer ? <DebugViewer /> : <GameScreen />;
  return <Suspense fallback={null}>{page}</Suspense>;
}
