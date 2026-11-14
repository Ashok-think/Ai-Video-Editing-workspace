import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { desktopBackend, webBackend } from "./backend.ts";
import { useEditor } from "./store.ts";
import "./settings.ts";
import "./styles.css";

// `?project=example` skips the home screen and opens the example (used by tests and shared links).
const openExample = new URLSearchParams(location.search).get("project") === "example";
void useEditor.getState().init(desktopBackend() ?? webBackend(), { openExample });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
