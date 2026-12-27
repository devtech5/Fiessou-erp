import { useEffect, useState } from "react";

import { modulesPour, parGroupe, type Enseigne, type Entreprise, type Groupe, type Module } from "@fiessou/noyau";

import { DESSINS, DESSINS_GROUPES, Icone } from "../icones.tsx";
import { Feuille } from "../mouvement.tsx";
import { Embleme, Signature } from "./Enseigne.tsx";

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
  /** La clé du module ouvert, vide sur l'accueil. */
  actif: string;
}

const Lien = ({ m, actif }: { m: Module; actif: string }) => (
  <a href={`#${m.cle}`} aria-current={actif === m.cle ? "page" : undefined}>
    <Icone nom={DESSINS[m.cle] ?? "dossier"} />
    <span>{m.nom}</span>
  </a>
);
const Accueil = ({ actif }: { actif: string }) => (
  <a href="#" aria-current={actif === "" ? "page" : undefined}>
    <Icone nom="maison" />
    <span>Accueil</span>
  </a>
);

/** L'accueil puis les modules. Nombreux, ils se rangent par familles qui se déplient. */
function Liens({ entreprise, actif, ouverte }: Props & { ouverte?: Groupe }) {
  return (
    <>
      <Accueil actif={actif} />
      {parGroupe(modulesPour(entreprise)).map(({ groupe, modules }) =>
        // Une famille d'un seul module s'ouvre directement.
        !groupe || modules.length === 1 ? (
          modules.map((m) => <Lien key={m.cle} m={m} actif={actif} />)
        ) : (
          <details key={`${groupe} ${modules.some((m) => m.cle === actif)}`} open={groupe === ouverte || modules.some((m) => m.cle === actif)}>
            <summary>
              <Icone nom={DESSINS_GROUPES[groupe]} />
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
        ),
      )}
    </>
  );
}

/** Sur ordinateur, le menu complet reste ouvert à gauche. */
export const MenuComplet = (props: Props) => (
  <nav className="cote menu" aria-label="Menu">
    <Liens {...props} />
    <Signature />
  </nav>
);

/** Sur tablette, une colonne étroite : une icône et un nom. Une famille ouvre le menu à sa page. */
export const MenuEtroit = ({ entreprise, actif, ouvrir }: Props & { ouvrir: (groupe: Groupe) => void }) => (
  <nav className="cote etroite" aria-label="Menu">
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
  </nav>
);

/** Sur téléphone, le menu glisse depuis la gauche. Suivre un lien le referme. */
export const Tiroir = ({
  entreprise,
  enseigne,
  actif,
  ouverte,
  fermer,
}: Props & { enseigne: Enseigne | null; ouverte?: Groupe; fermer: () => void }) => (
  <Feuille titre="Menu" forme="tiroir" fermer={fermer}>
    <nav className="menu" aria-label="Menu" onClick={(e) => (e.target as Element).closest("a") && fermer()}>
      <div className="maison">
        <Embleme enseigne={enseigne} />
        <strong>{entreprise.nom}</strong>
        <button aria-label="Fermer le menu" onClick={fermer}>
          <Icone nom="croix" />
        </button>
      </div>
      <Liens entreprise={entreprise} actif={actif} ouverte={ouverte} />
      <div className="pied-menu">
        <a href="#compte">
          <Icone nom="personnes" />
          <span>Mon compte</span>
        </a>
        <a href="#activites">
          <Icone nom="echange" />
          <span>Changer d’activité</span>
        </a>
      </div>
      <Signature />
    </nav>
  </Feuille>
);
