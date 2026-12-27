import "@fontsource-variable/lexend";
import "./style.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";

import { App } from "./App.tsx";
import { ESSAI } from "./demo.ts";
import { BandeauEssai } from "./ecrans/Demo.tsx";
import { demarrer } from "./magasin.ts";

registerSW();
createRoot(document.getElementById("racine")!).render(
  <StrictMode>
    {ESSAI && <BandeauEssai />}
    <App />
  </StrictMode>,
);
void demarrer();
