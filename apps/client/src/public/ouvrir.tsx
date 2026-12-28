import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { Site } from "./Site.tsx";

createRoot(document.getElementById("racine")!).render(
  <StrictMode>
    <Site />
  </StrictMode>,
);
