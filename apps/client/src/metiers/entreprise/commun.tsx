import type { InputHTMLAttributes, ReactNode } from "react";
import { createPortal } from "react-dom";

import {
  formaterF,
  jourDe,
  modulesPour,
  MOYENS,
  type Bureau,
  type Demande,
  type Entreprise,
  type Moyen,
  type Statut,
} from "@fiessou/noyau";

import { EnTete } from "../../ecrans/Ticket.tsx";

export const STATUTS: Record<Statut, string> = {
  attente: "À approuver",
  validee: "Approuvé, à décaisser",
  payee: "Décaissé",
  refusee: "Refusé",
  annulee: "Annulé",
};
export const EtatDemande = ({ statut }: { statut: Statut }) => <span className={`etat ${statut}`}>{STATUTS[statut]}</span>;

export const somme = (liste: readonly { montant: number }[]) => liste.reduce((s, x) => s + x.montant, 0);
export const pluriel = (n: number, nom: string) => `${n} ${nom}${n > 1 ? "s" : ""}`;
export const enCours = (d: Demande) => d.statut === "attente" || d.statut === "validee";

/** Le propriétaire décide de tout. Un gérant ne valide pas sa propre demande. */
export const peutDecider = (e: Entreprise, d: Demande) =>
  d.statut === "attente" && (e.role === "proprietaire" || (e.role === "gerant" && d.demandeur.id !== e.moi?.id));
export const peutPayer = (e: Entreprise, d: Demande) =>
  d.statut === "validee" && (e.role === "proprietaire" || e.role === "gerant" || e.role === "comptable");

/** Un bouton par endroit où il y a de l'argent, avec ce qu'il en reste. */
export function PayerAvec({
  bureau,
  montant,
  occupe,
  payer,
}: {
  bureau: Bureau;
  montant: number;
  occupe: boolean;
  payer: (m: Moyen) => void;
}) {
  return (
    <div className="choix">
      {(Object.keys(MOYENS) as Moyen[]).map((m) => {
        const reste = bureau.soldes.find((s) => s.moyen === m)!.montant;
        return (
          <button key={m} type="button" disabled={occupe} onClick={() => payer(m)}>
            {MOYENS[m]}
            <span className="doux">
              {reste >= montant ? `Solde : ${formaterF(reste)}` : `Solde insuffisant : ${formaterF(Math.max(0, reste))}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const PasOuvert = () => <p>Ce module n’est pas ouvert pour cette entreprise.</p>;
/** Ce qu'il reste à ouvrir hors de Fiessou pour que le module donne tout. */
export function Exige({ entreprise, module }: { entreprise: Entreprise; module: string }) {
  const exige = modulesPour(entreprise).find((m) => m.cle === module)?.exige;
  return exige ? <p className="message">{exige}</p> : null;
}
export const aujourdhui = () => jourDe(Date.now());

/** Une liste de choix faite à partir d'un dictionnaire clé, libellé. */
export function Choisir({
  titre,
  nom,
  options,
  defaut,
  changer,
}: {
  titre: string;
  nom: string;
  options: Record<string, string>;
  defaut?: string;
  changer?: (v: string) => void;
}) {
  return (
    <label className="champ">
      {titre}
      <select name={nom} defaultValue={defaut} onChange={(e) => changer?.(e.target.value)}>
        {Object.entries(options).map(([cle, texte]) => (
          <option key={cle} value={cle}>
            {texte}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Une ligne de saisie. Les autres propriétés vont telles quelles au champ. */
export function Champ({ titre, ...reste }: { titre: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="champ">
      {titre}
      <input autoComplete="off" {...reste} />
    </label>
  );
}

/** Avancer ou reculer d'un mois ou d'un jour. */
export function Periode({ titre, avant, apres }: { titre: string; avant: () => void; apres: (() => void) | null }) {
  return (
    <div className="periode">
      <button className="bouton creux" aria-label="Précédent" onClick={avant}>
        ‹
      </button>
      <h2>{titre}</h2>
      <button className="bouton creux" aria-label="Suivant" disabled={!apres} onClick={apres ?? undefined}>
        ›
      </button>
    </div>
  );
}

/** Une feuille A4, invisible à l'écran : seule l'impression la montre. */
export function Feuille({ entreprise, titre, children }: { entreprise: Entreprise; titre: string; children: ReactNode }) {
  return createPortal(
    <section className="papier a4" aria-hidden="true">
      <EnTete entreprise={entreprise} />
      <h1>{titre}</h1>
      {children}
      <footer>
        <small>Propulsé par Fiessou</small>
      </footer>
    </section>,
    document.body,
  );
}
/** Deux colonnes : libellé et valeur. Les lignes vides ne s'impriment pas. */
export const Lignes = ({ lignes }: { lignes: readonly (readonly [string, ReactNode])[] }) => (
  <table>
    <tbody>
      {lignes
        .filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false)
        .map(([nom, valeur]) => (
          <tr key={nom}>
            <td>{nom}</td>
            <td>{valeur}</td>
          </tr>
        ))}
    </tbody>
  </table>
);
