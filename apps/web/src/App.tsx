import { lazy, Suspense } from "react";
import { GameScreen } from "./screen/GameScreen";

// The debug viewer exists only in development builds; production builds drop this import.
const DebugViewer = import.meta.env.DEV
  ? lazy(() => import("./debug/DebugViewer").then((m) => ({ default: m.DebugViewer })))
  : null;

/** Phase 2, milestone 1: the game screen with a bot-only game. Setup and menus come later. */
export function App() {
  const path = window.location.pathname.replace(/\/+$/, "");
  if (path === "/debug" && DebugViewer) {
    return (
      <Suspense fallback={null}>
        <DebugViewer />
      </Suspense>
    );
  }
  return <GameScreen />;
}
