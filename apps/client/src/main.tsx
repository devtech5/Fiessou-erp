import "@fontsource-variable/lexend";
import "./style.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";

import { App } from "./App.tsx";
import { demarrer } from "./magasin.ts";

registerSW();
createRoot(document.getElementById("racine")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void demarrer();
