import { useEffect, useState, type ReactNode } from "react";

import { nomLieu, ouverture, RUBRIQUES_ANNUAIRE, type Carte } from "@fiessou/noyau";

import { api } from "../api.ts";
import { initiales } from "../outils.tsx";
import { Lien } from "../public/Lien.tsx";
import { Banniere, COULEURS } from "./dessins.tsx";
import { versFiche } from "./navigation.ts";

export interface Lecture<T> {
  donnees: T | null;
  erreur: string | null;
  recommencer: () => void;
  recevoir: (d: T) => void;
}
/**
 * Lit au serveur, et relit quand la clé change. En attendant la suite, l'écran
 * garde ce qu'il montrait ; une réponse arrivée trop tard est ignorée.
 */
export function useLecture<T>(cle: string, lire: () => Promise<T>): Lecture<T> {
  const [vue, definir] = useState<{ donnees: T | null; erreur: string | null }>({ donnees: null, erreur: null });
  const [essai, reessayer] = useState(0);
  useEffect(() => {
    let perime = false;
    lire().then(
      (donnees) => perime || definir({ donnees, erreur: null }),
      (e: Error) => perime || definir((v) => ({ ...v, erreur: e.message })),
    );
    return () => {
      perime = true;
    };
    // « lire » change à chaque dessin : seule la clé dit s'il faut relire.
  }, [cle, essai]);
  return { ...vue, recommencer: () => reessayer((n) => n + 1), recevoir: (donnees) => definir({ donnees, erreur: null }) };
}

/** Ce qui s'affiche tant que rien n'est arrivé, ou quand rien n'arrive. */
export const Attente = ({ lecture: { donnees, erreur, recommencer } }: { lecture: Omit<Lecture<unknown>, "recevoir"> }) =>
  erreur ? (
    <div className="message" role="alert">
      <p>{erreur}</p>
      <button className="bouton creux" onClick={recommencer}>
        Réessayer
      </button>
    </div>
  ) : donnees === null ? (
    <p className="doux" role="status">
      Chargement…
    </p>
  ) : null;

export const Embleme = ({ carte }: { carte: Pick<Carte, "id" | "nom" | "logo" | "couleur" | "rubrique"> }) =>
  carte.logo ? (
    <img className="ann-embleme" src={api.annuaire.adresseLogo(carte.id, carte.logo)} alt="" />
  ) : (
    <span className="ann-embleme" style={{ background: carte.couleur ?? COULEURS[carte.rubrique] }} aria-hidden="true">
      {initiales(carte.nom)}
    </span>
  );

export function Ouvert({ horaires }: Pick<Carte, "horaires">) {
  const o = ouverture(horaires, Date.now());
  return o && <span className={`ann-heure${o.ouvert ? " ouvert" : ""}`}>{o.texte}</span>;
}

export const CarteEntreprise = ({ carte }: { carte: Carte }) => (
  <li className="ann-carte">
    <Banniere carte={carte} />
    <div>
      <h3>
        <Lien href={versFiche(carte.id)}>{carte.nom}</Lien>
      </h3>
      <p>
        {RUBRIQUES_ANNUAIRE[carte.rubrique]}, {nomLieu(carte)}
      </p>
      <Ouvert horaires={carte.horaires} />
    </div>
  </li>
);

/** Une rangée de cartes : on la fait glisser au doigt sur téléphone, elle se range en grille ailleurs. */
export const Cartes = ({ cartes, glisse }: { cartes: readonly Carte[]; glisse?: boolean }) => (
  <ul className={glisse ? "ann-cartes glisse" : "ann-cartes"}>
    {cartes.map((c) => (
      <CarteEntreprise key={c.id} carte={c} />
    ))}
  </ul>
);

export const Partie = ({ titre, suite, children }: { titre: string; suite?: ReactNode; children: ReactNode }) => (
  <section className="ann-partie">
    <div className="ann-titre">
      <h2>{titre}</h2>
      {suite}
    </div>
    {children}
  </section>
);
