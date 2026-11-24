import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { engine } from "@/game/engine";
import { useGame } from "@/game/store";
import { heightAt } from "@/game/terrain";
import { ITEMS } from "@/game/data";

// Dev-only хук для headless-проверок (tools/screenshot.mjs): телепорт игрока,
// высота рельефа, предметы и чтение стейта из консоли. В прод-сборку не попадает.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__archon = { engine, useGame, heightAt, ITEMS };
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => undefined));
}
