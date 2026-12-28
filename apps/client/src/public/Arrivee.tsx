import { useState, type ReactNode } from "react";

import { Logo } from "../ecrans/Logo.tsx";
import { aller } from "./adresses.ts";
import { MODULES_PHARES } from "./contenu.ts";
import { IconePleine } from "./icones.tsx";
import { Lien } from "./Lien.tsx";
import { Icone } from "./traits.tsx";

const ANNUAIRE = [
  ["projets", "BTP"],
  ["communication", "Communication"],
  ["transport", "Transport"],
  ["depots", "Distribution"],
  ["boutiques", "Boutiques"],
  ["restaurants", "Restaurants"],
] as const;

type Cote = "public" | "pro";

/** L'arrivée : le visiteur cherche une entreprise, ou il gère la sienne. */
export function Arrivee() {
  const [choisi, definirChoisi] = useState<Cote | null>(null);
  const entrer = (cote: Cote, adresse: string) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return aller(adresse);
    definirChoisi(cote);
    setTimeout(() => aller(adresse), 430);
  };
  return (
    <main className={choisi ? "pub-arrivee pub-choisie" : "pub-arrivee"}>
      <h1 className="muet">Fiessou : choisissez Public ou Pro</h1>
      <div className="pub-enseigne">
        <Logo />
        Fiessou
      </div>
      <Porte
        cote="public"
        ouverte={choisi === "public"}
        entrer={entrer}
        adresse="/annuaire"
        nom="Public"
        titre="L’annuaire des entreprises"
        texte="Trouvez une entreprise, un service ou un produit. Recherche libre, sans compte."
      >
        {ANNUAIRE.map(([icone, nom]) => (
          <Tuile key={nom} icone={icone}>
            {nom}
          </Tuile>
        ))}
      </Porte>
      <Porte
        cote="pro"
        ouverte={choisi === "pro"}
        entrer={entrer}
        adresse="/pro"
        nom="Pro"
        titre="La solution digitale des entreprises"
        texte="Gérez vos employés, vos ventes et vos comptes au même endroit."
      >
        {MODULES_PHARES.map(({ icone, nom }, i) => (
          <Tuile key={nom} icone={icone} grande={i === 0}>
            {i === 0 ? (
              <span>
                <b>{nom}</b>
                Présences, tâches, paie
              </span>
            ) : (
              nom
            )}
          </Tuile>
        ))}
      </Porte>
    </main>
  );
}

const Tuile = ({ icone, grande = false, children }: { icone: string; grande?: boolean; children: ReactNode }) => (
  <li className={grande ? "pub-grande" : undefined}>
    <IconePleine nom={icone} />
    {children}
  </li>
);

/** Toute la moitié est un lien : on y entre d'un seul geste. */
function Porte(p: {
  cote: Cote;
  ouverte: boolean;
  entrer: (cote: Cote, adresse: string) => void;
  adresse: string;
  nom: string;
  titre: string;
  texte: string;
  children: ReactNode;
}) {
  return (
    <section className={`pub-porte pub-porte-${p.cote} ${p.ouverte ? "pub-ouverte" : ""}`}>
      <h2>{p.nom}</h2>
      <h3>{p.titre}</h3>
      <p>{p.texte}</p>
      <Lien
        className="pub-entrer"
        href={p.adresse}
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          p.entrer(p.cote, p.adresse);
        }}
      >
        <span>Entrer côté {p.nom}</span>
        <Icone nom="fleche" />
      </Lien>
      <ul aria-hidden="true">{p.children}</ul>
    </section>
  );
}
