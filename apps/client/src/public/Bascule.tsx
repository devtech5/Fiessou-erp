import "./bascule.css";

import { Lien } from "./Lien.tsx";

/** Passer du côté Public au côté Pro, en haut des deux. Il se pose sur un fond sombre. */
export const Bascule = ({ cote }: { cote: "public" | "pro" }) => (
  <nav className="pub-bascule" aria-label="Partie du site">
    <Lien href="/annuaire" aria-current={cote === "public" ? "page" : undefined}>
      Public
    </Lien>
    <Lien href="/pro" aria-current={cote === "pro" ? "page" : undefined}>
      Pro
    </Lien>
  </nav>
);
