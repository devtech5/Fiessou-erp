import "./style.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.tsx";
import { ESSAI } from "./demo.ts";
import { BandeauEssai } from "./ecrans/Demo.tsx";
import { demarrer } from "./magasin.ts";

createRoot(document.getElementById("racine")!).render(
  <StrictMode>
    {ESSAI && <BandeauEssai />}
    <App />
  </StrictMode>,
);
void demarrer();
