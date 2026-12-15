import { DebugViewer } from "./debug/DebugViewer";

/** Phase 1: the debug viewer is the whole app. The real game UI arrives in Phase 2. */
export function App() {
  return <DebugViewer />;
}
