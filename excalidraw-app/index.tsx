import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";

import "../excalidraw-app/sentry";

import ExcalidrawApp from "./App";
import "./atlas-theme.scss";
import "./atlas-motion.scss";
import { startLayout } from "./data/layout";
import { startMotion } from "./data/motion";

// the entry's JavaScript and CSS loaded and ran (`scripts/stats/perf.mjs`)
performance.mark("excalidraw:app-start");

window.__EXCALIDRAW_SHA__ = import.meta.env.VITE_APP_GIT_SHA;
const rootElement = document.getElementById("root")!;
const root = createRoot(rootElement);
registerSW();
root.render(
  <StrictMode>
    <ExcalidrawApp />
  </StrictMode>,
);

startMotion();
startLayout();

// hide the launch splash once the first frames of the editor are on screen
const hideSplash = () => {
  const el = document.getElementById("app-splash");
  if (!el) {
    return;
  }
  el.classList.add("is-hiding");
  setTimeout(() => el.remove(), 500);
};
const waitForEditor = (tries = 0) => {
  if (document.querySelector(".excalidraw canvas.interactive") || tries > 100) {
    requestAnimationFrame(() => requestAnimationFrame(hideSplash));
  } else {
    setTimeout(() => waitForEditor(tries + 1), 60);
  }
};
waitForEditor();
