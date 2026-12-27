import { useEffect, useState } from "react";

import {
  alerteDe,
  bilan,
  enCsv,
  finDeMois,
  formaterF,
  jourDe,
  libelleMois,
  modulesPour,
  moisDe,
  moisVoisin,
  parGroupe,
  registreDe,
  registresDu,
  REGISTRES,
  statutDe,
  totauxPaie,
  type Ecriture,
  type Etat,
  type Fiche,
} from "@fiessou/noyau";

import { lireActivites, lireJournal } from "../../magasin.ts";
import { date, heure, telechargerCsv, type PropsEcran } from "../../outils.tsx";
import { affiche } from "./champs.tsx";
import { aujourdhui, PasOuvert, Periode } from "./commun.tsx";
import { ListeFiches } from "./Registre.tsx";

const debutDe = (mois: string) => new Date(Number(mois.slice(0, 4)), Number(mois.slice(5)) - 1, 1).getTime();

/** Les chiffres d'un mois, module par module. Tout vient de ce qui est déjà saisi. */
export function Rapports({ etat }: PropsEcran) {
  const [mois, definirMois] = useState(moisDe(aujourdhui()));
  const [ecritures, definirEcritures] = useState<Ecriture[]>([]);
  useEffect(() => {
    let present = true;
    const fin = debutDe(moisVoisin(mois, 1));
    void lireJournal({ debut: debutDe(mois), fin }).then((j) => present && definirEcritures(j));
    return () => void (present = false);
  }, [mois, etat]);
  if (!etat.bureau) return <PasOuvert />;
  const lignes = chiffres(etat, mois, ecritures);
  const alertes = etat.fiches
    .filter((f) => modulesPour(etat.entreprise!).some((m) => m.cle === registreDe(f.registre)!.module))
    .flatMap((f) => {
      const jours = alerteDe(f, aujourdhui());
      return jours === null ? [] : [{ f, jours }];
    })
    .sort((a, b) => a.jours - b.jours);
  return (
    <>
      <h1>Rapports</h1>
      <Periode
        titre={libelleMois(mois)}
        avant={() => definirMois(moisVoisin(mois, -1))}
        apres={mois < moisDe(aujourdhui()) ? () => definirMois(moisVoisin(mois, 1)) : null}
      />
      <table className="tableau">
        <tbody>
          {lignes.map(([module, nom, valeur]) => (
            <tr key={module + nom}>
              <td>
                {nom}
                <span className="doux bloc">{module}</span>
              </td>
              <td>{valeur}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="bouton creux large"
        onClick={() => telechargerCsv(`rapport-${mois}`, enCsv([["Module", "Chiffre", "Valeur"], ...lignes]))}
      >
        Exporter vers Excel
      </button>
      {alertes.length > 0 && (
        <section className="pile">
          <h2>Échéances à surveiller ({alertes.length})</h2>
          <ListeFiches fiches={alertes.map((a) => a.f)} etat={etat} avecRegistre />
        </section>
      )}
    </>
  );
}

function chiffres(etat: Etat, mois: string, ecritures: Ecriture[]): [string, string, string][] {
  const { encaisse, depense } = bilan(ecritures);
  const ouverts = new Set(modulesPour(etat.entreprise!).map((m) => m.cle));
  const duMois = (jour: string) => jour >= `${mois}-01` && jour <= finDeMois(mois);
  const factures = etat.pieces.filter((p) => p.genre === "facture" && p.statut !== "annulee" && duMois(jourDe(p.le)));
  const paie = totauxPaie(etat.paie?.bulletins.filter((b) => b.mois === mois) ?? []);
  const absents = etat.rh?.conges.filter((c) => c.statut === "accorde" && c.genre !== "permission" && moisDe(c.debut) === mois).length ?? 0;
  const lignes: [string, string, string][] = [
    ["Comptabilité", "Recettes", formaterF(encaisse)],
    ["Comptabilité", "Dépenses", formaterF(depense)],
    ["Comptabilité", "Solde du mois", formaterF(encaisse - depense)],
    ["Devis et factures", "Facturé TTC", formaterF(factures.reduce((s, p) => s + p.total, 0))],
    ["Devis et factures", "Reste à encaisser", formaterF(factures.reduce((s, p) => s + p.reste, 0))],
    ["Paie", "Masse salariale, charges comprises", formaterF(paie.cout)],
    ["Congés et permissions", "Absences accordées", String(absents)],
  ];
  for (const [cle, r] of Object.entries(REGISTRES)) {
    const siennes = etat.fiches.filter((f) => f.registre === cle && duMois(jourDe(f.le)));
    if (!ouverts.has(r.module) || siennes.length === 0) continue;
    const finies = siennes.filter((f) => statutDe(f)?.clos === "bien").length;
    lignes.push([r.nom, "Fiches créées", `${siennes.length}${finies > 0 ? `, dont ${finies} ${finies > 1 ? "closes" : "close"}` : ""}`]);
  }
  return lignes;
}

const ACTIONS: Record<string, string> = {
  vente: "Vente",
  depense: "Dépense",
  "credit.regle": "Créance réglée",
  "client.enregistre": "Fiche client",
  "article.enregistre": "Fiche article",
  "stock.mouvement": "Mouvement de stock",
  "article.detaille": "Fiche détaillée d’un article",
  "article.cout": "Coût de revient modifié",
  "lot.recu": "Lot réceptionné",
  "lot.sorti": "Lot sorti du stock",
  "depot.transfert": "Transfert entre dépôts",
  "caisse.ouverte": "Caisse ouverte",
  "caisse.cloturee": "Caisse clôturée",
  "revient.enregistre": "Prix de revient calculé",
  "ecriture.passee": "Opération diverse",
  "piece.livree": "Bon de livraison",
  "demande.faite": "Bon de caisse demandé",
  "demande.decidee": "Bon de caisse examiné",
  "demande.payee": "Bon de caisse décaissé",
  "demande.annulee": "Bon de caisse annulé",
  "avance.retenue": "Avance retenue",
  "fonds.mouvement": "Mouvement de trésorerie",
  "visite.arrivee": "Arrivée d’un visiteur",
  "visite.depart": "Départ d’un visiteur",
  "presence.notee": "Présence pointée",
  "conge.demande": "Congé demandé",
  "conge.decide": "Congé examiné",
  "conge.annule": "Congé annulé",
  "conge.solde": "Solde de congés repris",
  "reglages.presences": "Horaires modifiés",
  "reglages.paie": "Barème de paie modifié",
  "contrat.enregistre": "Contrat de travail",
  "bulletin.etabli": "Bulletin établi",
  "bulletin.paye": "Bulletin payé",
  "bulletin.annule": "Bulletin annulé",
  "cotisations.versees": "Cotisations versées",
  "piece.emise": "Devis ou facture émis",
  "piece.repondue": "Réponse à un devis",
  "piece.reglee": "Règlement de facture",
  "piece.annulee": "Facture ou devis annulé",
  "mobile.transaction": "Transaction mobile money",
  "mobile.decidee": "Transaction examinée",
  "mobile.annulee": "Transaction annulée",
  "mobile.commission": "Commission reçue",
  "mobile.reglages": "Réseaux modifiés",
  "fiche.creee": "Fiche créée",
  "fiche.modifiee": "Fiche modifiée",
  "fiche.statut": "Changement de statut",
  "fiche.note": "Note ajoutée",
  "fiche.point": "Point coché",
  "fiche.lue": "Lecture attestée",
  "fiche.reglee": "Règlement",
  "fiche.encaissee": "Encaissement",
  "fiche.quittee": "Fiche confiée à quelqu’un d’autre",
  "fiche.photo": "Photo ajoutée",
  "fiche.retiree": "Fiche supprimée",
};

export function Journal({ etat }: PropsEcran) {
  const [lignes, definir] = useState<Awaited<ReturnType<typeof lireActivites>>>([]);
  useEffect(() => {
    let present = true;
    void lireActivites().then((l) => present && definir(l));
    return () => void (present = false);
  }, [etat]);
  return (
    <>
      <h1>Journal d’activité</h1>
      <ul className="liste">
        {lignes.map((l) => (
          <li key={l.id}>
            <div className="pousse">
              {ACTIONS[l.type] ?? "Opération"}
              <p className="doux">
                {[l.detail && (registreDe(l.detail)?.nom ?? l.detail), l.auteur, `le ${date(l.le)} à ${heure(l.le)}`]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {lignes.length === 300 && <p className="doux">Les 300 dernières opérations.</p>}
    </>
  );
}

const tableau = (cle: string, fiches: Fiche[]) => {
  const r = registreDe(cle)!;
  return enCsv([
    ["Numéro", "Créée le", "Par", "Statut", ...r.champs.map((c) => c.nom)],
    ...fiches.map((f) => [
      f.numero ?? "",
      new Date(f.le).toLocaleDateString("fr-FR"),
      f.par?.nom ?? f.auteur ?? "",
      statutDe(f)?.nom ?? "",
      // Un montant reste un nombre : Excel peut l'additionner.
      ...r.champs.map((c) => (typeof f.valeurs[c.cle] === "number" ? (f.valeurs[c.cle] as number) : affiche(c, f.valeurs))),
    ]),
  ]);
};

/** Ses données appartiennent à l'entreprise : chaque registre s'exporte. */
export function Donnees({ etat }: PropsEcran) {
  const pleins = Object.entries(REGISTRES)
    .map(([cle, r]) => ({ cle, r, fiches: etat.fiches.filter((f) => f.registre === cle) }))
    .filter((x) => x.fiches.length > 0);
  return (
    <>
      <h1>Données</h1>
      <p>Chaque registre s’exporte vers Excel. Les recettes et les dépenses s’exportent depuis la comptabilité.</p>
      {pleins.length === 0 && <p className="doux">Aucun registre rempli pour le moment.</p>}
      <ul className="liste">
        {pleins.map(({ cle, r, fiches }) => (
          <li key={cle}>
            <span className="pousse">
              {r.nom} <span className="doux">({fiches.length})</span>
            </span>
            <button className="lien" onClick={() => telechargerCsv(cle, tableau(cle, fiches))} aria-label={`Exporter ${r.nom}`}>
              Exporter
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Le vocabulaire de l'entreprise, module par module : on apprend en travaillant. */
export function Guide({ etat }: PropsEcran) {
  const { role } = etat.entreprise!;
  return (
    <>
      <h1>Guide</h1>
      <p>Ce que veut dire chaque module, et ce qu’on y fait.</p>
      {parGroupe(modulesPour(etat.entreprise!)).map(({ groupe, modules }) => (
        <section key={groupe} className="pile">
          {groupe && <h2>{groupe}</h2>}
          <dl className="guide">
            {modules.map((m) => (
              <div key={m.cle}>
                <dt>
                  <a href={`#${m.cle}`}>{m.nom}</a>
                </dt>
                <dd>
                  {m.definition}
                  {registresDu(m.cle).map(([cle, r]) => {
                    const etapes = Object.values(r.statuts ?? {}).filter((s) => s.clos !== "mal");
                    return (
                      etapes.length > 1 && (
                        <p key={cle} className="doux">
                          {r.nom} : {etapes.map((s) => s.nom.toLowerCase()).join(", puis ")}.
                        </p>
                      )
                    );
                  })}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {role === "employe" && <p className="doux">Votre responsable peut vous ouvrir d’autres modules.</p>}
    </>
  );
}
