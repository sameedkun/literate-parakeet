import "./app/pwa";
import "./app/whats-new"; // before anything writes to localStorage
import "./app/theme-mode";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installAudioUnlock } from "./app/sound";
import "./styles/tokens.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

installAudioUnlock();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
