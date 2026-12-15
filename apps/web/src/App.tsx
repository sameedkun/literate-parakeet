import { lazy, Suspense } from "react";

const GameScreen = lazy(() =>
  import("./screen/GameScreen").then((m) => ({ default: m.GameScreen })),
);

// Development-only pages; production builds drop these imports.
const DebugViewer = import.meta.env.DEV
  ? lazy(() => import("./debug/DebugViewer").then((m) => ({ default: m.DebugViewer })))
  : null;
const DesignPage = import.meta.env.DEV
  ? lazy(() => import("./design/DesignPage").then((m) => ({ default: m.DesignPage })))
  : null;

/** Routes: the game screen; in development also /debug and /design/{a,b,c}. */
export function App() {
  const path = window.location.pathname.replace(/\/+$/, "");
  let page = <GameScreen />;
  if (path === "/debug" && DebugViewer) page = <DebugViewer />;
  const design = /^\/design(?:\/(\w))?$/.exec(path);
  if (design && DesignPage) page = <DesignPage dir={design[1] ?? ""} />;
  return <Suspense fallback={null}>{page}</Suspense>;
}
