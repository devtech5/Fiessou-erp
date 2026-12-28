import { useEffect, useState } from "react";

import { bilan, formaterF, versCsv, type Ecriture } from "@fiessou/noyau";

import { lireJournal } from "../magasin.ts";
import { date, heure, telechargerCsv, type PropsEcran } from "../outils.tsx";
import { Indicateurs, Tete } from "./Page.tsx";

const UNITES = { jour: "Jour", semaine: "Semaine", mois: "Mois" } as const;
type Unite = keyof typeof UNITES;

/** Début et fin (exclue) de la période, `recul` unités avant maintenant. La semaine commence le lundi. */
function periode(unite: Unite, recul: number): [Date, Date] {
  const n = new Date();
  const [a, m, j] = [n.getFullYear(), n.getMonth(), n.getDate()];
  if (unite === "mois") return [new Date(a, m - recul, 1), new Date(a, m - recul + 1, 1)];
  if (unite === "jour") return [new Date(a, m, j - recul), new Date(a, m, j - recul + 1)];
  const lundi = j - ((n.getDay() + 6) % 7) - 7 * recul;
  return [new Date(a, m, lundi), new Date(a, m, lundi + 7)];
}

function titrePeriode(unite: Unite, debut: Date, fin: Date) {
  if (unite === "mois") return debut.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  if (unite === "jour") return debut.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return `Du ${date(debut.getTime())} au ${date(fin.getTime() - 1)}`;
}

/** La période regardée : un jour, une semaine ou un mois, et les flèches pour remonter le temps. */
export function usePeriode(depart: Unite) {
  const [unite, definirUnite] = useState<Unite>(depart);
  const [recul, definirRecul] = useState(0);
  const [debut, fin] = periode(unite, recul);
  return { unite, recul, debut, fin, definirUnite, definirRecul };
}

export const ChoixPeriode = ({ unite, recul, debut, fin, definirUnite, definirRecul }: ReturnType<typeof usePeriode>) => (
  <>
    <div className="onglets" role="group" aria-label="Période">
      {(Object.keys(UNITES) as Unite[]).map((u) => (
        <button
          key={u}
          aria-pressed={unite === u}
          onClick={() => {
            definirUnite(u);
            definirRecul(0);
          }}
        >
          {UNITES[u]}
        </button>
      ))}
    </div>
    <div className="periode">
      <button className="bouton creux" aria-label="Période précédente" onClick={() => definirRecul(recul + 1)}>
        ‹
      </button>
      <h2 aria-live="polite">{titrePeriode(unite, debut, fin)}</h2>
      <button className="bouton creux" aria-label="Période suivante" disabled={recul === 0} onClick={() => definirRecul(recul - 1)}>
        ›
      </button>
    </div>
  </>
);

/** Recettes et dépenses, lues dans le même journal que la caisse : rien à ressaisir. */
export function Comptes({ etat }: PropsEcran) {
  const p = usePeriode("mois");
  const { unite, debut, fin } = p;
  const [ecritures, definirEcritures] = useState<Ecriture[] | null>(null);
  useEffect(() => {
    let present = true;
    void lireJournal({ debut: debut.getTime(), fin: fin.getTime() }).then((j) => present && definirEcritures(j));
    return () => void (present = false);
  }, [debut.getTime(), fin.getTime(), etat]);

  const b = bilan(ecritures ?? []);
  const du = etat.clients.reduce((s, c) => s + c.du, 0);
  const telecharger = () => {
    const jour = `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, "0")}-${String(debut.getDate()).padStart(2, "0")}`;
    telechargerCsv(`comptes-${unite}-${jour}`, versCsv(ecritures!));
  };
  return (
    <>
      <Tete titre="Comptabilité" sous="Recettes et dépenses, lues dans la caisse">
        {ecritures && ecritures.length > 0 && (
          <button className="bouton creux" onClick={telecharger}>
            Exporter vers Excel
          </button>
        )}
      </Tete>
      <ChoixPeriode {...p} />
      <Indicateurs
        liste={[
          { nom: "Solde de la période", valeur: formaterF(b.reste) },
          { nom: "Recettes", valeur: formaterF(b.encaisse), ton: "bien" },
          { nom: "Dépenses", valeur: formaterF(b.depense), ton: "alerte" },
        ]}
      />
      <div className="cote-a-cote egales">
        <Tableau titre="Recettes" total={b.encaisse} lignes={b.parMoyen} vide="Aucune recette sur cette période." />
        <Tableau titre="Dépenses" total={b.depense} lignes={b.parMotif} vide="Aucune dépense sur cette période." />
      </div>
      {(b.aCredit > 0 || du > 0) && (
        <section className="serre">
          <h2>Créances clients</h2>
          {b.aCredit > 0 && <p>Ventes à crédit de la période : {formaterF(b.aCredit)}.</p>}
          {du > 0 && (
            <p>
              Créances en cours : {formaterF(du)}. <a href="#clients">Voir les clients</a>
            </p>
          )}
        </section>
      )}
      {ecritures && ecritures.length > 0 && (
          <details>
            <summary>Voir les {ecritures.length} lignes</summary>
            <ul className="liste">
              {ecritures.slice(0, 300).map((e) => (
                <li key={e.id}>
                  <div className="pousse">
                    {e.libelle}
                    <p className="doux">
                      {date(e.le)} à {heure(e.le)}, {e.moyen}
                      {e.auteur && `, saisi par ${e.auteur}`}
                    </p>
                  </div>
                  <b>
                    {e.genre === "depense" && "− "}
                    {formaterF(e.montant)}
                  </b>
                </li>
              ))}
            </ul>
            {ecritures.length > 300 && <p className="doux">Les 300 plus récentes. Le fichier Excel les contient toutes.</p>}
          </details>
      )}
    </>
  );
}

const Tableau = ({
  titre,
  total,
  lignes,
  vide,
}: {
  titre: string;
  total: number;
  lignes: { nom: string; montant: number }[];
  vide: string;
}) => (
  <section className="serre">
    <h2>
      {titre} : {formaterF(total)}
    </h2>
    {lignes.length === 0 ? (
      <p className="doux">{vide}</p>
    ) : (
      <ul className="liste">
        {lignes.map((l) => (
          <li key={l.nom}>
            <span className="pousse">{l.nom}</span>
            <b>{formaterF(l.montant)}</b>
          </li>
        ))}
      </ul>
    )}
  </section>
);
