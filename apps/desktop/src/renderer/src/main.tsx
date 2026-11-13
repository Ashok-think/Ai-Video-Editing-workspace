import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { desktopBackend, webBackend } from "./backend.ts";
import { useEditor } from "./store.ts";
import "./styles.css";

void useEditor.getState().init(desktopBackend() ?? webBackend());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
