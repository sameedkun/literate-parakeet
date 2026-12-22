import { lazy, Suspense, useEffect } from "react";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { usePath } from "./app/router";
import { pageTitle } from "./app/title";
import { UpdatePrompt } from "./online/UpdatePrompt";
import "./screens/screens.css";

const Home = lazy(() => import("./screens/Home").then((m) => ({ default: m.Home })));
const Setup = lazy(() => import("./screens/Setup").then((m) => ({ default: m.Setup })));
const Settings = lazy(() => import("./screens/Settings").then((m) => ({ default: m.Settings })));
const HowToPlay = lazy(() => import("./screens/HowToPlay").then((m) => ({ default: m.HowToPlay })));
const GameScreen = lazy(() =>
  import("./screen/GameScreen").then((m) => ({ default: m.GameScreen })),
);
const PlayOnline = lazy(() =>
  import("./online/PlayOnline").then((m) => ({ default: m.PlayOnline })),
);
const RoomScreen = lazy(() =>
  import("./online/RoomScreen").then((m) => ({ default: m.RoomScreen })),
);

// The debug viewer exists only in development builds; production builds drop this import.
const DebugViewer = import.meta.env.DEV
  ? lazy(() => import("./debug/DebugViewer").then((m) => ({ default: m.DebugViewer })))
  : null;

/**
 * Screens: / (home), /new (setup), /game, /settings, /how-to-play, /online (play online), /r/CODE (an online
 * room); in development also /debug.
 */
export function App() {
  const path = usePath();
  useEffect(() => {
    document.title = pageTitle(path);
  }, [path]);
  let page = <Home />;
  if (path === "/new") page = <Setup />;
  if (path === "/game") page = <GameScreen />;
  if (path === "/settings") page = <Settings />;
  if (path === "/how-to-play") page = <HowToPlay />;
  if (path === "/online") page = <PlayOnline />;
  const room = /^\/r\/([^/]+)$/.exec(path)?.[1];
  if (room) page = <RoomScreen code={room} />;
  if (path === "/debug" && DebugViewer) page = <DebugViewer />;
  return (
    <ErrorBoundary key={path}>
      <Suspense fallback={null}>{page}</Suspense>
      {(path === "/online" || room) && <UpdatePrompt />}
    </ErrorBoundary>
  );
}
