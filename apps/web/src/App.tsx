import { lazy, Suspense } from "react";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { usePath } from "./app/router";
import "./screens/screens.css";

const Home = lazy(() => import("./screens/Home").then((m) => ({ default: m.Home })));
const Setup = lazy(() => import("./screens/Setup").then((m) => ({ default: m.Setup })));
const Settings = lazy(() => import("./screens/Settings").then((m) => ({ default: m.Settings })));
const GameScreen = lazy(() =>
  import("./screen/GameScreen").then((m) => ({ default: m.GameScreen })),
);

// The debug viewer exists only in development builds; production builds drop this import.
const DebugViewer = import.meta.env.DEV
  ? lazy(() => import("./debug/DebugViewer").then((m) => ({ default: m.DebugViewer })))
  : null;

/** Screens: / (home), /new (setup), /game, /settings; in development also /debug. */
export function App() {
  const path = usePath();
  let page = <Home />;
  if (path === "/new") page = <Setup />;
  if (path === "/game") page = <GameScreen />;
  if (path === "/settings") page = <Settings />;
  if (path === "/debug" && DebugViewer) page = <DebugViewer />;
  return (
    <ErrorBoundary key={path}>
      <Suspense fallback={null}>{page}</Suspense>
    </ErrorBoundary>
  );
}
