import { useEffect, useRef, useState, type ReactNode } from "react";

import { modulesPour, parGroupe, type Enseigne, type Entreprise, type Groupe, type Module } from "@fiessou/noyau";

import { DEMO } from "../demo.ts";
import { DESSINS, DESSINS_GROUPES, Icone } from "../icones.tsx";
import { Feuille } from "../mouvement.tsx";
import { ChangerDePersonnage } from "./Demo.tsx";
import { Embleme } from "./Enseigne.tsx";

/** Les mêmes bornes que dans style.css. */
const TABLETTE = "(min-width: 700px)";
const ORDINATEUR = "(min-width: 1100px)";
const lireAppareil = () => (matchMedia(ORDINATEUR).matches ? "ordinateur" : matchMedia(TABLETTE).matches ? "tablette" : "telephone");

/** La place dont dispose l'écran : elle change quand on tourne une tablette. */
export function useAppareil() {
  const [appareil, definir] = useState(lireAppareil);
  useEffect(() => {
    const suivre = () => definir(lireAppareil());
    const bornes = [matchMedia(TABLETTE), matchMedia(ORDINATEUR)];
    bornes.forEach((b) => b.addEventListener("change", suivre));
    return () => bornes.forEach((b) => b.removeEventListener("change", suivre));
  }, []);
  return appareil;
}

interface Props {
  entreprise: Entreprise;
  enseigne: Enseigne | null;
  /** La clé du module ouvert, vide sur l'accueil. */
  actif: string;
}

const REDUIT = "fiessou-menu-reduit";
/** Le menu de l'ordinateur reste comme on l'a laissé sur cet appareil. */
export const lireReduit = () => localStorage.getItem(REDUIT) === "oui";
export const garderReduit = (reduit: boolean) => (reduit ? localStorage.setItem(REDUIT, "oui") : localStorage.removeItem(REDUIT));

const Lien = ({ m, actif }: { m: Module; actif: string }) => (
  <a className="entree" href={`#${m.cle}`} aria-current={actif === m.cle ? "page" : undefined}>
    <Icone nom={DESSINS[m.cle] ?? "dossier"} />
    <span>{m.nom}</span>
  </a>
);
const Accueil = ({ actif }: { actif: string }) => (
  <a className="entree" href="#" aria-current={actif === "" ? "page" : undefined}>
    <Icone nom="maison" />
    <span>Accueil</span>
  </a>
);

/** L'accueil puis les modules. Nombreux, ils se rangent par domaines qui se déplient. */
function Liens({ entreprise, actif, ouverte }: Omit<Props, "enseigne"> & { ouverte?: Groupe }) {
  return (
    <>
      <Accueil actif={actif} />
      {parGroupe(modulesPour(entreprise)).map(({ groupe, modules }) => {
        // Un domaine d'un seul module s'ouvre directement.
        if (!groupe || modules.length === 1) return modules.map((m) => <Lien key={m.cle} m={m} actif={actif} />);
        const ici = modules.some((m) => m.cle === actif);
        return (
          <details key={`${groupe} ${ici}`} className={ici ? "ici" : ""} open={groupe === ouverte || ici}>
            <summary>
              <span className="cube">
                <Icone nom={DESSINS_GROUPES[groupe]} />
              </span>
              <span>{groupe}</span>
              <small>{modules.length}</small>
              <Icone nom="chevron" />
            </summary>
            <div>
              {modules.map((m) => (
                <Lien key={m.cle} m={m} actif={actif} />
              ))}
            </div>
          </details>
        );
      })}
    </>
  );
}

/** Le client est chez lui : son logo, son nom et son slogan en haut du menu. */
const Maison = ({ entreprise, enseigne, children }: { entreprise: Entreprise; enseigne: Enseigne | null; children?: ReactNode }) => (
  <div className="maison">
    <Embleme enseigne={enseigne} />
    <span>
      <strong>{entreprise.nom}</strong>
      {enseigne?.slogan && <small>{enseigne.slogan}</small>}
    </span>
    {children}
  </div>
);

/** Sur ordinateur, le menu complet reste ouvert à gauche. */
export function MenuComplet({ reduire, ...props }: Props & { reduire: () => void }) {
  const ref = useRef<HTMLElement>(null);
  // Un module ouvert depuis une recherche ou un lien se retrouve dans le menu.
  useEffect(() => {
    // Accolades voulues : scrollIntoView rend une promesse dans les navigateurs récents, et React la prendrait pour un nettoyage.
    ref.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [props.actif]);
  return (
  <nav ref={ref} className="cote menu" aria-label="Menu">
    <Maison {...props} />
    <div className="liens-menu">
      <Liens {...props} />
    </div>
    <div className="pied-menu">
      <button className="entree" onClick={reduire}>
        <Icone nom="menu" />
        Réduire le menu
      </button>
    </div>
  </nav>
  );
}

/** Sur tablette, une colonne étroite : une icône et un nom. Un domaine ouvre le menu à sa page. */
export const MenuEtroit = ({
  entreprise,
  enseigne,
  actif,
  ouvrir,
  agrandir,
}: Props & { ouvrir: (groupe: Groupe) => void; agrandir?: () => void }) => (
  <nav className="cote etroite" aria-label="Menu">
    <Embleme enseigne={enseigne} />
    <Accueil actif={actif} />
    {parGroupe(modulesPour(entreprise)).map(({ groupe, modules }) =>
      !groupe || modules.length === 1 ? (
        modules.map((m) => <Lien key={m.cle} m={m} actif={actif} />)
      ) : (
        <button
          key={groupe}
          aria-haspopup="dialog"
          aria-current={modules.some((m) => m.cle === actif) ? "true" : undefined}
          onClick={() => ouvrir(groupe)}
        >
          <Icone nom={DESSINS_GROUPES[groupe]} />
          <span>{groupe}</span>
        </button>
      ),
    )}
    {agrandir && (
      <button onClick={agrandir}>
        <Icone nom="menu" />
        Agrandir
      </button>
    )}
  </nav>
);

/** Sur téléphone, le menu glisse depuis la gauche. Suivre un lien le referme. */
export const Tiroir = ({ entreprise, enseigne, actif, ouverte, fermer }: Props & { ouverte?: Groupe; fermer: () => void }) => (
  <Feuille titre="Menu" forme="tiroir" fermer={fermer}>
    <nav className="menu" aria-label="Menu" onClick={(e) => (e.target as Element).closest("a") && fermer()}>
      <Maison entreprise={entreprise} enseigne={enseigne}>
        <button aria-label="Fermer le menu" onClick={fermer}>
          <Icone nom="croix" />
        </button>
      </Maison>
      <div className="liens-menu">
        <Liens entreprise={entreprise} actif={actif} ouverte={ouverte} />
      </div>
      <div className="pied-menu">
        <a className="entree" href="#compte">
          <Icone nom="personnes" />
          <span>Mon compte</span>
        </a>
        <a className="entree" href="#activites">
          <Icone nom="echange" />
          <span>Changer d’activité</span>
        </a>
        {DEMO && <ChangerDePersonnage classe="entree" />}
      </div>
    </nav>
  </Feuille>
);
