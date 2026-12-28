import { useEffect, useRef, useState, type ReactNode } from "react";

import { modulesPour, parGroupe, type Etat, type Module } from "@fiessou/noyau";

import { aSuivre, attentes } from "../metiers/entreprise/alertes.ts";
import { TuileEmployes } from "../metiers/entreprise/TuileEmployes.tsx";
import type { PropsEcran } from "../outils.tsx";
import { choisir, garderTuiles, lireTuiles, TUILES, VEDETTE } from "../tuiles.ts";
import { LignesASuivre, nombreux, Recherche } from "./Essentiel.tsx";
import { IconePleine } from "./IconePleine.tsx";
import { useAppareil } from "./Menu.tsx";

export interface Chiffre {
  nom: string;
  valeur: ReactNode;
  detail?: string;
  adresse?: string;
  /** Quelque chose attend quelqu'un. */
  presse?: boolean;
}
/** Trois chiffres au plus, au-dessus des tuiles : où est l'argent et ce qui attend. */
export const Bande = ({ liste }: { liste: Chiffre[] }) => (
  <div className="bande">
    {liste.slice(0, 3).map(({ nom, valeur, detail, adresse, presse }) => {
      const contenu = (
        <>
          <span>{nom}</span>
          <b className={presse ? "presse" : ""}>{valeur}</b>
          {detail && <small>{detail}</small>}
        </>
      );
      return adresse ? (
        <a key={nom} href={`#${adresse}`}>
          {contenu}
        </a>
      ) : (
        <div key={nom}>{contenu}</div>
      );
    })}
  </div>
);

export const chiffreASuivre = (etat: Etat): Chiffre => {
  const n = aSuivre(etat).filter((cle) => cle !== "demandes").length;
  return { nom: "À suivre", valeur: n, detail: n > 0 ? "Voir les échéances" : "Rien ne presse", adresse: "suivre" };
};

/** « tous » : combien de modules en tout. La grande tuile des employés laisse une case, que leur liste complète occupe. */
const Grille = ({ modules, etat, tous }: { modules: Module[]; etat: Etat; tous?: number }) => {
  const nombres = attentes(etat);
  return (
    <nav className="tuiles" aria-label="Modules">
      {modules.map((m) => {
        if (tous && m.cle === VEDETTE) return <TuileEmployes key={m.cle} etat={etat} nom={m.nom} />;
        const n = nombres[m.cle];
        return (
          <a key={m.cle} href={`#${m.cle}`}>
            <IconePleine cle={m.cle} />
            <span>{m.nom}</span>
            {!!n && (
              <i>
                {n}
                <span className="muet"> en attente</span>
              </i>
            )}
          </a>
        );
      })}
      {tous && (
        <a href="#modules" className="tuile-tous">
          <b>{tous}</b>
          <span>Tous les modules</span>
        </a>
      )}
    </nav>
  );
};

/** Un petit commerce voit tous ses modules. Une grande entreprise en voit huit, qu'elle choisit, et le reste en un geste. */
export function Tuiles({ etat, vue, children }: Pick<PropsEcran, "etat" | "vue"> & { children?: ReactNode }) {
  const e = etat.entreprise!;
  const siens = modulesPour(e);
  const grand = nombreux(e);
  const choisis = grand ? choisir(lireTuiles(e.id, vue.compte!.id), siens) : siens;
  const large = grand && !!etat.rh && choisis.some((m) => m.cle === VEDETTE);
  return (
    <>
      <Grille etat={etat} modules={choisis} tous={large ? siens.length : undefined} />
      {(grand || children) && (
        <div className="pied-tuiles">
          {grand && (
            <>
              {!large && (
                <a className="bouton" href="#modules">
                  Tous les modules ({siens.length})
                </a>
              )}
              <a className="bouton creux" href="#tuiles">
                Choisir mes tuiles
              </a>
            </>
          )}
          {children}
        </div>
      )}
    </>
  );
}

/** Tous les modules, domaine par domaine. Le domaine choisi est dans l'adresse : on y revient avec Précédent. */
export function TousLesModules({ etat, argument }: PropsEcran) {
  const groupes = parGroupe(modulesPour(etat.entreprise!));
  const choisi = groupes.find((g) => g.groupe && encodeURIComponent(g.groupe) === argument);
  const telephone = useAppareil() === "telephone";
  const puces = useRef<HTMLElement>(null);
  useEffect(() => {
    puces.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [argument]);
  return (
    <>
      <h1>Tous les modules</h1>
      {telephone && <Recherche etat={etat} />}
      {groupes.length > 1 && (
        <nav ref={puces} className="puces" aria-label="Domaines">
          <a href="#modules" aria-current={choisi ? undefined : "true"}>
            Tous
          </a>
          {groupes.map(({ groupe }) => (
            <a key={groupe} href={`#modules-${encodeURIComponent(groupe!)}`} aria-current={choisi?.groupe === groupe ? "true" : undefined}>
              {groupe}
            </a>
          ))}
        </nav>
      )}
      <Grille etat={etat} modules={choisi?.modules ?? groupes.flatMap((g) => g.modules)} />
    </>
  );
}

export function ChoisirTuiles({ etat, vue }: PropsEcran) {
  const e = etat.entreprise!;
  const compteId = vue.compte!.id;
  const siens = modulesPour(e);
  const [choix, definir] = useState(() => choisir(lireTuiles(e.id, compteId), siens).map((m) => m.cle));
  const garder = (cles: string[] | null) => {
    garderTuiles(e.id, compteId, cles);
    location.hash = "";
  };
  return (
    <>
      <a className="retour" href="#">
        Retour à l’accueil
      </a>
      <div>
        <h1>Choisir mes tuiles</h1>
        <p className="doux">
          {choix.length} sur {TUILES}. Elles s’affichent sur votre accueil, sur cet appareil, dans l’ordre où vous les cochez.
          {choix.length >= TUILES && " Pour en mettre une autre, décochez-en une."}
        </p>
      </div>
      {parGroupe(siens).map(({ groupe, modules }) => (
        <fieldset key={groupe} className="choix-tuiles">
          <legend>{groupe ?? "Modules"}</legend>
          {modules.map((m) => {
            const coche = choix.includes(m.cle);
            return (
              <label key={m.cle}>
                <input
                  type="checkbox"
                  checked={coche}
                  disabled={!coche && choix.length >= TUILES}
                  onChange={() => definir(coche ? choix.filter((c) => c !== m.cle) : [...choix, m.cle])}
                />
                <IconePleine cle={m.cle} />
                {m.nom}
              </label>
            );
          })}
        </fieldset>
      ))}
      <div className="pied-tuiles colle">
        <button className="bouton" disabled={choix.length === 0} onClick={() => garder(choix)}>
          Enregistrer
        </button>
        <button className="bouton creux" onClick={() => garder(null)}>
          Choix par défaut
        </button>
      </div>
    </>
  );
}

export const Suivre = ({ etat }: PropsEcran) => (
  <>
    <a className="retour" href="#">
      Retour à l’accueil
    </a>
    <h1>À suivre</h1>
    <section className="carte">
      <LignesASuivre etat={etat} tout />
    </section>
  </>
);
