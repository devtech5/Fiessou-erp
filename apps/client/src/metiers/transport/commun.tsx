import {
  aEncaisser,
  chauffeurDe,
  ficheChauffeur,
  formaterF,
  jourCourt,
  normaliserTelephone,
  nomDeFiche,
  type Etat,
  type Fiche,
  type ValeurFiche,
} from "@fiessou/noyau";

import { lien } from "../entreprise/champs.tsx";
import { aujourdhui } from "../entreprise/commun.tsx";
import { adresseDe, EtatFiche } from "../entreprise/Registre.tsx";

export const texte = (v: ValeurFiche | undefined) => (typeof v === "string" ? v : "");
export const parHeure = (a: Fiche, b: Fiche) => quand(a).localeCompare(quand(b));
const quand = (f: Fiche) => `${texte(f.valeurs.date)} ${texte(f.valeurs.heure)}`;
export const chauffeur = (f: Fiche, etat: Etat) => etat.fiches.find((x) => x.registre === "chauffeurs" && x.id === chauffeurDe(f));
export const monChauffeur = (etat: Etat) => ficheChauffeur(etat.entreprise!.moi?.id ?? null, etat.fiches);

/** Le jour en toutes lettres seulement s'il n'est pas aujourd'hui. */
export const moment = (f: Fiche) =>
  [f.valeurs.date !== aujourdhui() && jourCourt(texte(f.valeurs.date)), texte(f.valeurs.heure)].filter(Boolean).join(" à ");

export function LigneTrajet({ f, etat }: { f: Fiche; etat: Etat }) {
  const reste = aEncaisser(f);
  const sien = lien(f.valeurs.chauffeur);
  const client = etat.entreprise!.role !== "employe";
  return (
    <li>
      <div className="tete">
        <div className="pousse">
          <a href={adresseDe(f)}>
            {moment(f)}, {nomDeFiche(f)}
          </a>
          <p className="trajet">
            <span>{texte(f.valeurs.depart)}</span>
            <span>{texte(f.valeurs.arrivee)}</span>
          </p>
          {client && (sien ? <p className="doux">{sien.nom}</p> : <span className="etat attente">À affecter</span>)}
        </div>
        <div className="serre droite">
          <b>{formaterF(Number(f.valeurs.prix))}</b>
          <EtatFiche f={f} />
          {reste > 0 && <span className="doux">Reste {formaterF(reste)}</span>}
        </div>
      </div>
    </li>
  );
}

export const ListeTrajets = ({ fiches, etat, vide }: { fiches: readonly Fiche[]; etat: Etat; vide?: string }) =>
  fiches.length > 0 ? (
    <ul className="liste">
      {fiches.map((f) => (
        <LigneTrajet key={f.id} f={f} etat={etat} />
      ))}
    </ul>
  ) : vide ? (
    <p className="doux">{vide}</p>
  ) : null;

/** Appeler ou écrire, sans recopier le numéro. */
export function Joindre({
  nom,
  telephone,
  message,
  ecrire = "WhatsApp",
}: {
  nom: string;
  telephone: string;
  message?: string;
  ecrire?: string;
}) {
  const numero = normaliserTelephone(telephone);
  if (!telephone) return null;
  return (
    <div className="deux">
      <a className="bouton creux" href={`tel:${numero ?? telephone}`} aria-label={`Appeler ${nom}`}>
        Appeler
      </a>
      {numero && (
        <a
          className="bouton creux"
          href={`https://wa.me/${numero.slice(1)}${message ? `?text=${encodeURIComponent(message)}` : ""}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Écrire à ${nom} sur WhatsApp`}
        >
          {ecrire}
        </a>
      )}
    </div>
  );
}
