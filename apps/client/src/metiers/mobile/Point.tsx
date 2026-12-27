import { useEffect, useState } from "react";

import {
  enCsv,
  formaterF,
  jourDe,
  MOYENS,
  pointMobile,
  TRANSACTIONS,
  type Ecriture,
  type Transaction,
  type Volume,
} from "@fiessou/noyau";

import { ChoixPeriode, usePeriode } from "../../ecrans/Comptes.tsx";
import { lireJournal, lireTransactions } from "../../magasin.ts";
import { date, heure, telechargerCsv, type PropsEcran } from "../../outils.tsx";
import { GESTION } from "../ecran.ts";
import { Ligne } from "./Guichet.tsx";

const STATUTS = { attente: "À approuver", faite: "Faite", refusee: "Refusée", annulee: "Annulée" } as const;
const sansEspaces = (t: string) => t.toLowerCase().replace(/\s/g, "");

/** Volumes, agents et commissions, puis chaque transaction pour répondre à une réclamation. */
export function Point({ etat }: PropsEcran) {
  const p = usePeriode("semaine");
  const { unite } = p;
  const [debut, fin] = [p.debut.getTime(), p.fin.getTime()];
  const [transactions, definirTransactions] = useState<Transaction[]>([]);
  const [ecritures, definirEcritures] = useState<Ecriture[]>([]);
  const [recherche, definirRecherche] = useState("");
  useEffect(() => {
    let present = true;
    void Promise.all([lireTransactions({ debut, fin }), lireJournal({ debut, fin })]).then(([t, e]) => {
      if (!present) return;
      definirTransactions(t);
      definirEcritures(e);
    });
    return () => void (present = false);
  }, [debut, fin, etat]);
  if (!etat.mobile) return <p>Ce module n’est pas ouvert pour cette activité.</p>;

  const point = pointMobile(transactions, etat.mobile.reglages, jourDe);
  const recue = ecritures.filter((e) => e.genre === "commission").reduce((s, e) => s + e.montant, 0);
  const cherche = sansEspaces(recherche);
  const trouvees = transactions.filter((t) => [t.client, t.nom, t.reference, t.numero ?? "", String(t.montant)].some((x) => sansEspaces(x).includes(cherche)));
  const exporter = () =>
    telechargerCsv(
      `mobile-money-${unite}-${jourDe(debut)}`,
      enCsv([
        ["Numéro", "Date", "Heure", "Type", "Réseau", "Montant en F CFA", "Numéro du client", "Nom", "Référence", "Agent", "Statut", "Motif"],
        ...transactions.map((t) => [
          t.numero ?? "",
          new Date(t.le).toLocaleDateString("fr-FR"),
          heure(t.le),
          TRANSACTIONS[t.genre].nom,
          MOYENS[t.reseau],
          t.montant,
          t.client,
          t.nom,
          t.reference,
          t.auteur ?? "",
          STATUTS[t.statut],
          t.motif ?? "",
        ]),
      ]),
    );
  return (
    <>
      <h1>Point d’activité</h1>
      <ChoixPeriode {...p} />
      <section className="caisse">
        <span>Volume traité</span>
        <b>{formaterF(point.montant)}</b>
        <span>
          {point.nombre} transaction{point.nombre > 1 ? "s" : ""}
        </span>
      </section>
      <ul className="liste">
        <li>
          <div className="pousse">
            Commission estimée
            <p className="doux">
              {point.commission > 0 || point.nombre === 0 ? "Selon vos taux" : "Donnez vos taux dans Réseaux pour la calculer"}
            </p>
          </div>
          <b>{formaterF(point.commission)}</b>
        </li>
        <li>
          <div className="pousse">
            Commission reçue
            <p className="doux">Versée par les opérateurs sur cette période</p>
          </div>
          <b>{formaterF(recue)}</b>
        </li>
      </ul>
      {point.nombre > 0 && (
        <>
          <Volumes titre="Par type" lignes={point.parGenre} />
          <Volumes titre="Par réseau" lignes={point.parReseau} />
          <Volumes titre="Par agent" lignes={point.parAgent} />
          {unite !== "jour" && (
            <Volumes titre="Par jour" lignes={point.parJour.map((v) => ({ ...v, nom: date(new Date(`${v.nom}T12:00`).getTime()) }))} />
          )}
        </>
      )}
      <section className="pile">
        <h2>Transactions</h2>
        {transactions.length === 0 ? (
          <p className="doux">Aucune transaction sur cette période.</p>
        ) : (
          <>
            <label className="champ">
              Chercher un numéro, un nom, une référence ou un montant
              <input type="search" value={recherche} onChange={(e) => definirRecherche(e.target.value)} autoComplete="off" />
            </label>
            {trouvees.length === 0 ? (
              <p className="doux">Rien ne correspond.</p>
            ) : (
              <ul className="liste">
                {trouvees.slice(0, 20).map((t) => (
                  <Ligne key={t.id} t={t} responsable={GESTION.includes(etat.entreprise!.role)} jour={date(t.le)} />
                ))}
              </ul>
            )}
            {trouvees.length > 20 && <p className="doux">Les 20 plus récentes. Cherchez, ou exportez pour tout voir.</p>}
            <button className="bouton creux large" onClick={exporter}>
              Exporter vers Excel
            </button>
          </>
        )}
      </section>
    </>
  );
}

const Volumes = ({ titre, lignes }: { titre: string; lignes: Volume[] }) => {
  const plus = Math.max(...lignes.map((l) => l.montant));
  return (
    <section className="serre">
      <h2>{titre}</h2>
      <ul className="liste">
        {lignes.map((l) => (
          <li key={l.nom}>
            <div className="pousse">
              {l.nom}
              <p className="doux">
                {l.nombre} transaction{l.nombre > 1 ? "s" : ""}
              </p>
            </div>
            <b>{formaterF(l.montant)}</b>
            <span className="part-volume" aria-hidden="true">
              <i style={{ width: `${(100 * l.montant) / plus}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};
