import { useState } from "react";

import {
  ajouterJours,
  jourLong,
  jourSemaine,
  NATURES_CONGE,
  nomDeFiche,
  peutCreer,
  registreDe,
  REGISTRES,
  statutDe,
  type Etat,
} from "@fiessou/noyau";

import type { PropsEcran } from "../../outils.tsx";
import { estOuvert } from "./champs.tsx";
import { aujourdhui, PasOuvert, Periode } from "./commun.tsx";
import { adresseDe, ecranRegistre, EtatFiche } from "./Registre.tsx";

const Creneaux = ecranRegistre("planning");

const jourDeSemaine = (jour: string) =>
  new Date(`${jour}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

interface Ligne {
  cle: string;
  heure: string;
  titre: string;
  detail: string;
  adresse: string;
}

/** Tout ce qui tombe ce jour-là : agenda, échéances des autres modules et congés. */
function lignesDu(etat: Etat, jour: string): Ligne[] {
  const e = etat.entreprise!;
  const lignes: Ligne[] = [];
  for (const f of etat.fiches) {
    const r = registreDe(f.registre)!;
    const agenda = f.registre === "creneaux";
    const champ = agenda ? "date" : f.registre === "missions" ? "depart" : r.echeance?.champ;
    if (!champ || f.valeurs[champ] !== jour || statutDe(f)?.clos || !estOuvert(e, f)) continue;
    const { debut, fin, lieu } = f.valeurs;
    lignes.push({
      cle: f.id,
      heure: agenda ? [debut, fin].filter(Boolean).join(" à ") : "",
      titre: nomDeFiche(f),
      detail: agenda ? String(lieu ?? "") : `${r.nom}, ${r.champs.find((c) => c.cle === champ)!.nom.toLowerCase()}`,
      adresse: adresseDe(f),
    });
  }
  for (const c of etat.rh?.conges ?? [])
    if (c.statut === "accorde" && c.debut <= jour && jour <= c.fin)
      lignes.push({
        cle: c.id,
        heure: c.heureDebut ? `${c.heureDebut} à ${c.heureFin}` : "",
        titre: c.demandeur.nom,
        detail: c.nature ? NATURES_CONGE[c.nature] : "Absence accordée",
        adresse: "#conges",
      });
  return lignes.sort((a, b) => a.heure.localeCompare(b.heure));
}

/** La semaine de l'équipe. Un employé n'y voit que ce qui le concerne. */
export function Planning(props: PropsEcran) {
  const { etat, argument = "planning" } = props;
  const e = etat.entreprise!;
  const [lundi, definirLundi] = useState(() => ajouterJours(aujourdhui(), 1 - jourSemaine(aujourdhui())));
  if (argument !== "planning") return <Creneaux {...props} />;
  if (!etat.bureau) return <PasOuvert />;
  return (
    <>
      <h1>Planning</h1>
      {peutCreer(REGISTRES.creneaux!, e.role) && (
        <a className="bouton large" href="#planning-nouveau.creneaux">
          Nouveau créneau
        </a>
      )}
      <Periode
        titre={`Semaine du ${jourLong(lundi)}`}
        avant={() => definirLundi(ajouterJours(lundi, -7))}
        apres={() => definirLundi(ajouterJours(lundi, 7))}
      />
      <div className="semaine">
        {Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i)).map((jour) => {
          const lignes = lignesDu(etat, jour);
          return (
            <section key={jour} className={jour === aujourdhui() ? "serre ce-jour" : "serre"}>
              <h2>{jourDeSemaine(jour)}</h2>
              {lignes.length === 0 ? (
                <p className="doux">Rien de prévu</p>
              ) : (
                <ul className="liste">
                  {lignes.map((l) => (
                    <li key={l.cle}>
                      <div className="pousse">
                        <a href={l.adresse}>{l.titre}</a>
                        <p className="doux">{[l.heure, l.detail].filter(Boolean).join(", ")}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

/** Ce que la personne doit faire, le plus pressé d'abord. */
/** Les tâches, missions et courriers confiés à cette personne, encore ouverts. */
export function mesTravaux(etat: Etat) {
  const { moi } = etat.entreprise!;
  const AGIR = ["taches", "missions", "courrier_arrivee", "transmissions"];
  if (!moi) return [];
  return etat.fiches
    .filter((f) => AGIR.includes(f.registre) && !statutDe(f)?.clos && estOuvert(etat.entreprise!, f))
    .filter((f) => ["responsable", "charge", "impute", "destinataire"].some((c) => (f.valeurs[c] as { id?: string } | null)?.id === moi.id));
}
export function MonTravail({ etat }: { etat: Etat }) {
  const miennes = mesTravaux(etat).slice(0, 8);
  if (miennes.length === 0) return null;
  return (
    <section className="pile">
      <h2>Mon travail</h2>
      <ul className="liste">
        {miennes.map((f) => (
          <li key={f.id}>
            <div className="pousse">
              <a href={adresseDe(f)}>{nomDeFiche(f)}</a>
              <p className="doux">{registreDe(f.registre)!.nom}</p>
            </div>
            <EtatFiche f={f} />
          </li>
        ))}
      </ul>
    </section>
  );
}
