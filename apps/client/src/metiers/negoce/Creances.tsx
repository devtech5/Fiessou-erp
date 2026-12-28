import { useEffect, useState } from "react";

import {
  balanceAgee,
  dettesDe,
  enCsv,
  formaterF,
  jourLong,
  trancheDe,
  TRANCHES,
  type Client,
  type Ecriture,
  type Etat,
  type Tranche,
} from "@fiessou/noyau";

import { lireJournal } from "../../magasin.ts";
import { date, telechargerCsv, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Feuille } from "../entreprise/commun.tsx";

const CLES = Object.keys(TRANCHES) as Tranche[];

export function Creances({ etat, argument }: PropsEcran) {
  const [journal, definirJournal] = useState<Ecriture[] | null>(null);
  useEffect(() => {
    let present = true;
    void lireJournal({}).then((j) => present && definirJournal(j.filter((e) => e.clientId !== null)));
    return () => void (present = false);
  }, [etat]);
  if (!journal) return <h1>Créances</h1>;
  const jour = aujourdhui();
  const lignes = etat.clients
    .filter((c) => c.du > 0)
    .map((client) => {
      const dettes = dettesDe(
        journal.filter((e) => e.clientId === client.id),
        etat.pieces.filter((p) => p.client.id === client.id),
        client.du,
      );
      return { client, dettes, ages: balanceAgee(dettes, jour) };
    });
  const seul = lignes.find((l) => l.client.id === argument);
  if (seul) return <Releve etat={etat} {...seul} journal={journal.filter((e) => e.clientId === argument)} />;
  const total = (t: Tranche) => lignes.reduce((s, l) => s + l.ages[t], 0);
  const tout = CLES.reduce((s, t) => s + total(t), 0);
  const retard = tout - total("non_echu");
  // Le retard le plus ancien d'abord.
  const ranges = [...lignes].sort((a, b) => [...CLES].reverse().reduce((s, t) => s || b.ages[t] - a.ages[t], 0));
  return (
    <>
      <h1>Créances</h1>
      <section className="caisse">
        <span>Vos clients vous doivent</span>
        <b>{formaterF(tout)}</b>
        {retard > 0 && <span>dont {formaterF(retard)} en retard</span>}
      </section>
      {lignes.length === 0 ? (
        <p className="doux">Aucun client ne vous doit d’argent.</p>
      ) : (
        <>
          <ul className="somme carte">
            {CLES.map((t) => (
              <li key={t}>
                {TRANCHES[t]} <b>{formaterF(total(t))}</b>
              </li>
            ))}
          </ul>
          <ul className="liste">
            {ranges.map(({ client, ages, dettes }) => {
              const pire = [...CLES].reverse().find((t) => ages[t] > 0) ?? "non_echu";
              return (
                <li key={client.id}>
                  <div className="pousse">
                    <a href={`#creances-${client.id}`}>{client.nom}</a>
                    <p className="doux">
                      {dettes.length > 1 ? `${dettes.length} dettes` : (dettes[0]?.libelle ?? "")}
                    </p>
                  </div>
                  <div className="serre droite">
                    <b>{formaterF(client.du)}</b>
                    <span className={`etat ${pire === "non_echu" ? "" : "attente"}`}>{TRANCHES[pire]}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            className="bouton creux large"
            onClick={() =>
              telechargerCsv(
                `creances-${jour}`,
                enCsv([
                  ["Client", "Téléphone", ...CLES.map((t) => TRANCHES[t]), "Total"],
                  ...ranges.map(({ client, ages }) => [client.nom, client.telephone ?? "", ...CLES.map((t) => ages[t]), client.du]),
                ]),
              )
            }
          >
            Exporter vers Excel
          </button>
        </>
      )}
    </>
  );
}

/** Tout ce que le client a acheté à crédit et payé, avec le solde après chaque ligne. */
function Releve({
  etat,
  client,
  dettes,
  journal,
}: {
  etat: Etat;
  client: Client;
  dettes: ReturnType<typeof dettesDe>;
  journal: Ecriture[];
}) {
  let solde = 0;
  const mouvements = journal
    .filter((e) => e.genre === "credit" || e.genre === "reglement")
    .reverse()
    .map((e) => {
      solde += e.genre === "credit" ? e.montant : -e.montant;
      return { e, solde };
    });
  const message = `Bonjour ${client.nom}, voici votre solde chez ${etat.entreprise!.nom} : ${formaterF(client.du)}. Merci de prévoir votre règlement.`;
  return (
    <>
      <h1>{client.nom}</h1>
      <section className="caisse">
        <span>Solde dû</span>
        <b>{formaterF(client.du)}</b>
      </section>
      <section className="pile">
        <h2>Ce qui reste à payer</h2>
        <ul className="liste">
          {dettes.map((d) => {
            const facture = etat.pieces.some((p) => p.id === d.id);
            const t = trancheDe(d.echeance, aujourdhui());
            return (
              <li key={d.id}>
                <div className="pousse">
                  {facture ? <a href={`#piece-${d.id}`}>{d.libelle}</a> : d.libelle}
                  <p className="doux">
                    À payer pour le {jourLong(d.echeance)}
                    {t !== "non_echu" && `, retard de ${TRANCHES[t].toLowerCase()}`}
                  </p>
                </div>
                <b>{formaterF(d.reste)}</b>
              </li>
            );
          })}
        </ul>
      </section>
      {client.telephone && (
        <a
          className="bouton large"
          href={`https://wa.me/${client.telephone.slice(1)}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
        >
          Relancer sur WhatsApp
        </a>
      )}
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer le relevé de compte
      </button>
      <p className="doux">
        Un règlement s’enregistre sur la facture, ou sur la fiche du client dans <a href="#clients">Clients</a>.
      </p>
      <a className="retour" href="#creances">Retour aux créances</a>
      <Feuille entreprise={etat.entreprise!} titre="Relevé de compte client">
        <p>
          <strong>{client.nom}</strong>, au {jourLong(aujourdhui())}
        </p>
        <table className="montants">
          <thead>
            <tr>
              <th>Date et libellé</th>
              <th>Débit</th>
              <th>Crédit</th>
              <th>Solde</th>
            </tr>
          </thead>
          <tbody>
            {mouvements.map(({ e, solde: apres }) => (
              <tr key={e.id}>
                <td>
                  {date(e.le)}, {e.libelle}
                </td>
                <td>{e.genre === "credit" && formaterF(e.montant)}</td>
                <td>{e.genre === "reglement" && formaterF(e.montant)}</td>
                <td>{formaterF(apres)}</td>
              </tr>
            ))}
            <tr className="total">
              <td>Reste à payer</td>
              <td />
              <td />
              <td>{formaterF(client.du)}</td>
            </tr>
          </tbody>
        </table>
      </Feuille>
    </>
  );
}
