import type { ReactNode } from "react";

import { Icone, type Trait } from "../icones.tsx";
import { useAppareil } from "./Menu.tsx";

/** Le haut d'une page : son titre, ce qu'on y fait, et ses gestes à droite. */
export const Tete = ({ titre, sous, children }: { titre: ReactNode; sous?: ReactNode; children?: ReactNode }) => (
  <div className="tete-page">
    <div>
      <h1>{titre}</h1>
      {sous && <p className="doux">{sous}</p>}
    </div>
    {children && <div className="gestes-page">{children}</div>}
  </div>
);

export interface Indicateur {
  nom: string;
  valeur: ReactNode;
  detail?: ReactNode;
  ton?: "bien" | "alerte" | "danger" | false;
  adresse?: string;
}
/** Les chiffres d'une page, côte à côte. */
export function Indicateurs({ liste }: { liste: (Indicateur | false | null | undefined)[] }) {
  return (
    <div className="indicateurs">
      {liste.map((i) => {
        if (!i) return null;
        const contenu = (
          <>
            <span>{i.nom}</span>
            <b>{i.valeur}</b>
            {i.detail && <small>{i.detail}</small>}
          </>
        );
        return i.adresse ? (
          <a key={i.nom} className={i.ton || ""} href={i.adresse}>
            {contenu}
          </a>
        ) : (
          <div key={i.nom} className={i.ton || ""}>
            {contenu}
          </div>
        );
      })}
    </div>
  );
}

/** Le titre d'une carte, avec son dessin et, à droite, un lien ou un total. */
export const TitreCarte = ({ dessin, titre, children }: { dessin: Trait; titre: ReactNode; children?: ReactNode }) => (
  <div className="titre-carte">
    <h2>
      <Icone nom={dessin} />
      {titre}
    </h2>
    {children}
  </div>
);

export const ChercherDans = ({ titre, valeur, changer }: { titre: string; valeur: string; changer: (v: string) => void }) => (
  <label className="recherche-liste">
    <span className="muet">{titre}</span>
    <Icone nom="loupe" />
    <input type="search" placeholder={titre} value={valeur} onChange={(e) => changer(e.target.value)} autoComplete="off" />
  </label>
);

export interface Colonne<T> {
  titre: string;
  /** La première colonne est le nom : elle ouvre la fiche. */
  rendu: (x: T) => ReactNode;
  /** Un montant se lit à droite, un état dessous sur téléphone. Un numéro ou une date reste sur une ligne. */
  genre?: "montant" | "etat" | "court";
}
/** Un tableau quand il y a la place, une liste sur téléphone. */
export function Tableau<T>({
  lignes,
  cle,
  colonnes,
  aller,
}: {
  lignes: readonly T[];
  cle: (x: T) => string;
  colonnes: Colonne<T>[];
  /** L'adresse de la fiche, ou ce qui l'ouvre. */
  aller?: (x: T) => string | (() => void) | null;
}) {
  const telephone = useAppareil() === "telephone";
  const [nom, ...suite] = colonnes;
  const bout = (c: Colonne<T>) => c.genre === "montant" || c.genre === "etat";
  const titre = (x: T) => {
    const ou = aller?.(x);
    if (!ou) return <strong>{nom!.rendu(x)}</strong>;
    return typeof ou === "string" ? (
      <a className="aller" href={ou}>
        {nom!.rendu(x)}
      </a>
    ) : (
      <button className="aller" onClick={ou}>
        {nom!.rendu(x)}
      </button>
    );
  };
  if (telephone)
    return (
      <ul className="liste">
        {lignes.map((x) => {
          const details = suite.filter((c) => !bout(c)).flatMap((c) => [c.rendu(x)].filter((r) => r || r === 0));
          const bouts = suite.filter(bout).map((c) => ({ c, r: c.rendu(x) }));
          return (
            <li key={cle(x)}>
              <div className="pousse">
                {titre(x)}
                {details.length > 0 && (
                  <p className="doux">
                    {details.map((d, i) => (
                      <span key={i}>
                        {i > 0 && ", "}
                        {d}
                      </span>
                    ))}
                  </p>
                )}
              </div>
              {bouts.some((b) => b.r) && <div className="bout">{bouts.map(({ c, r }) => r && (c.genre === "montant" ? <b key={c.titre}>{r}</b> : <span key={c.titre}>{r}</span>))}</div>}
            </li>
          );
        })}
      </ul>
    );
  return (
    <div className="grille">
      <table>
        <thead>
          <tr>
            {colonnes.map((c) => (
              <th key={c.titre} scope="col" className={c.genre === "montant" ? "a-droite" : ""}>
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((x) => (
            <tr key={cle(x)}>
              <td>{titre(x)}</td>
              {suite.map((c) => (
                <td key={c.titre} className={c.genre === "montant" ? "a-droite" : c.genre === "court" ? "une-ligne" : ""}>
                  {c.rendu(x)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
