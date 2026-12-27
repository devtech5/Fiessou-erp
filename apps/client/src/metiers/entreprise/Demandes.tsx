import { useState } from "react";
import { createPortal } from "react-dom";

import {
  formaterF,
  MOTIF_AVANCE,
  MOTIFS_ACHAT,
  nouvelId,
  type Bureau,
  type Collegue,
  type Demande,
  type Entreprise,
  type Moyen,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { date, entier, Erreur, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { enCours, EtatDemande, PayerAvec, peutDecider, peutPayer } from "./commun.tsx";
import { ChoixCollegue } from "./ChoixCollegue.tsx";

/** Tout le circuit au même endroit : ce qui attend d'abord, puis l'historique. */
export function Demandes({ etat, argument }: PropsEcran) {
  const [nouvelle, definirNouvelle] = useState(argument === "nouvelle");
  const { entreprise: e, bureau } = etat;
  if (!bureau || !e) return <p>Ce service n’est pas ouvert pour cette activité.</p>;
  if (nouvelle) {
    const fermer = () => definirNouvelle(false);
    return (
      <>
        <h1>Demander de l’argent</h1>
        <Demander entreprise={e} fait={fermer} />
        <button className="lien" onClick={fermer}>
          Retour
        </button>
      </>
    );
  }
  const ouvertes = bureau.demandes.filter(enCours);
  const finies = bureau.demandes.filter((d) => !enCours(d));
  return (
    <>
      <h1>Demandes d’argent</h1>
      <button className="bouton large" onClick={() => definirNouvelle(true)}>
        Nouvelle demande
      </button>
      <section className="pile">
        <h2>En cours</h2>
        <ListeDemandes demandes={ouvertes} entreprise={e} bureau={bureau} vide="Aucune demande en cours." />
      </section>
      {finies.length > 0 && (
        <section className="pile">
          <h2>Terminées</h2>
          <ListeDemandes demandes={finies} entreprise={e} bureau={bureau} vide="" />
        </section>
      )}
    </>
  );
}

/** L'employé demande pour lui. La direction et la comptable peuvent aussi écrire pour quelqu'un qui n'a pas de téléphone. */
export function Demander({ entreprise, fait }: { entreprise: Entreprise; fait: () => void }) {
  const { moi, equipe } = entreprise;
  const pourAutrui = entreprise.role !== "employe" && entreprise.role !== "vendeur" && entreprise.role !== "gardien";
  const [qui, definirQui] = useState<Collegue | null>(moi);
  const [genre, definirGenre] = useState<"achat" | "avance">("achat");
  const { enCours: occupe, erreur, lancer } = useAction();
  if (!moi && equipe.length === 0) return <p>Ajoutez d’abord votre personnel, dans Personnel.</p>;
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        void lancer(async () => {
          const montant = entier(f.get("montant"));
          if (!qui) throw new Error("Choisissez la personne qui demande.");
          if (montant === 0) throw new Error("Tapez le montant demandé.");
          await noter("demande.faite", {
            demandeId: nouvelId(),
            genre,
            motif: genre === "avance" ? MOTIF_AVANCE : String(f.get("motif")),
            detail: String(f.get("detail") ?? ""),
            montant,
            demandeur: { id: qui.id, nom: qui.nom },
            service: qui.service,
          });
          fait();
        });
      }}
    >
      {pourAutrui && <ChoixCollegue titre="Pour qui ?" equipe={equipe} choisi={qui} choisir={definirQui} />}
      {qui?.payeeIci && (
        <div className="onglets" role="group" aria-label="Genre de demande">
          <button type="button" aria-pressed={genre === "achat"} onClick={() => definirGenre("achat")}>
            Pour le travail
          </button>
          <button type="button" aria-pressed={genre === "avance"} onClick={() => definirGenre("avance")}>
            Avance sur salaire
          </button>
        </div>
      )}
      {genre === "achat" ? (
        <>
          <label className="champ">
            Pour quoi ?
            <select name="motif">
              {MOTIFS_ACHAT.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="champ">
            Précisez en quelques mots
            <input name="detail" required pattern=".*\S.*" maxLength={300} placeholder="Livraison à Bouaké" autoComplete="off" />
          </label>
        </>
      ) : (
        <p className="doux">L’avance sera retenue sur le prochain salaire.</p>
      )}
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={occupe}>
        Envoyer la demande
      </button>
    </form>
  );
}

export function ListeDemandes({
  demandes,
  entreprise,
  bureau,
  vide,
}: {
  demandes: Demande[];
  entreprise: Entreprise;
  bureau: Bureau;
  vide: string;
}) {
  if (demandes.length === 0) return <p className="doux">{vide}</p>;
  return (
    <ul className="liste">
      {demandes.map((d) => (
        <li key={d.id}>
          <div className="tete">
            <div className="pousse">
              <a href={`#demande-${d.id}`}>{d.detail || d.motif}</a>
              <p className="doux">
                {d.demandeur.id === entreprise.moi?.id ? "" : `${d.demandeur.nom}${d.service ? `, ${d.service}` : ""}. `}
                {d.detail && `${d.motif}. `}Le {date(d.le)}
              </p>
              {d.statut === "refusee" && d.raison && <p>Raison : {d.raison}</p>}
            </div>
            <div className="serre droite">
              <b>{formaterF(d.montant)}</b>
              <EtatDemande statut={d.statut} />
            </div>
          </div>
          <Gestes demande={d} entreprise={entreprise} bureau={bureau} />
        </li>
      ))}
    </ul>
  );
}

/** Ce que cette personne peut faire de cette demande, et rien d'autre. */
function Gestes({ demande: d, entreprise, bureau }: { demande: Demande; entreprise: Entreprise; bureau: Bureau }) {
  const [ouvert, definirOuvert] = useState<"refus" | "paiement" | null>(null);
  const { enCours: occupe, erreur, lancer } = useAction();
  const lien = { demandeId: d.id, demandeur: d.demandeur };
  const decider = (accord: boolean, raison = "") => void lancer(() => noter("demande.decidee", { ...lien, accord, raison }));
  const payer = (moyen: Moyen) =>
    void lancer(() => noter("demande.payee", { ...lien, genre: d.genre, motif: d.motif, detail: d.detail, montant: d.montant, moyen }));
  const annulerLien = (
    <button type="button" className="lien" onClick={() => definirOuvert(null)}>
      Annuler
    </button>
  );
  const decide = peutDecider(entreprise, d);
  const paie = peutPayer(entreprise, d);
  const sienne = d.demandeur.id === entreprise.moi?.id && enCours(d);
  if (!decide && !paie && !sienne) return null;
  return (
    <div className="gestes">
      <Erreur texte={erreur} />
      {ouvert === "refus" ? (
        <form
          className="pile"
          onSubmit={(e) => {
            e.preventDefault();
            decider(false, String(new FormData(e.currentTarget).get("raison")));
          }}
        >
          <label className="champ">
            Pourquoi ? {d.demandeur.nom} lira cette raison.
            <input name="raison" maxLength={300} autoComplete="off" placeholder="Facultatif" />
          </label>
          <button className="bouton" disabled={occupe}>
            Refuser la demande
          </button>
          {annulerLien}
        </form>
      ) : ouvert === "paiement" ? (
        <>
          <h2>Payer {formaterF(d.montant)} avec quoi ?</h2>
          <PayerAvec bureau={bureau} montant={d.montant} occupe={occupe} payer={payer} />
          {annulerLien}
        </>
      ) : (
        <>
          {decide && (
            <div className="deux">
              <button className="bouton" disabled={occupe} onClick={() => decider(true)}>
                Valider
              </button>
              <button className="bouton creux" disabled={occupe} onClick={() => definirOuvert("refus")}>
                Refuser
              </button>
            </div>
          )}
          {paie && (
            <button className="bouton" onClick={() => definirOuvert("paiement")}>
              Payer
            </button>
          )}
          {sienne && (
            <button className="lien" disabled={occupe} onClick={() => void lancer(() => noter("demande.annulee", lien))}>
              Retirer ma demande
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Une demande avec son histoire, et le bon à signer une fois payée. */
export function DemandeSeule({ etat, argument }: PropsEcran) {
  const { entreprise: e, bureau } = etat;
  const d = bureau?.demandes.find((x) => x.id === argument);
  const retour = <a href="#demandes">Toutes les demandes</a>;
  if (!d || !e || !bureau)
    return (
      <>
        <p>Cette demande est introuvable sur cet appareil.</p>
        {retour}
      </>
    );
  return (
    <>
      <div className="serre">
        <h1>{d.detail || d.motif}</h1>
        <p className="total">{formaterF(d.montant)}</p>
        <p>
          <EtatDemande statut={d.statut} />
        </p>
      </div>
      <ul className="etapes">
        <li>
          Demandé par {d.demandeur.nom}
          {d.service && `, ${d.service}`}
          <p className="doux">
            {date(d.le)} à {heure(d.le)}
            {d.numero && `, bon ${d.numero}`}
          </p>
        </li>
        {d.decideePar && (
          <li>
            {d.statut === "refusee" ? "Refusé" : "Validé"} par {d.decideePar}
            {d.raison && <p className="doux">{d.raison}</p>}
          </li>
        )}
        {d.payeeLe !== null && (
          <li>
            Payé par {d.payeePar}, {d.moyen}
            <p className="doux">
              {date(d.payeeLe)} à {heure(d.payeeLe)}
            </p>
          </li>
        )}
      </ul>
      <Gestes demande={d} entreprise={e} bureau={bureau} />
      {d.statut === "payee" && (
        <>
          <button className="bouton creux large" onClick={() => print()}>
            Imprimer le bon à signer
          </button>
          {createPortal(<Bon d={d} entreprise={e} />, document.body)}
        </>
      )}
      {retour}
    </>
  );
}

function Bon({ d, entreprise }: { d: Demande; entreprise: Entreprise }) {
  return (
    <section className="papier" aria-hidden="true">
      <header>
        <strong>{entreprise.nom}</strong>
        {entreprise.adresse && <p>{entreprise.adresse}</p>}
        {entreprise.telephone && <p>{entreprise.telephone}</p>}
      </header>
      <p>
        Bon de caisse {d.numero}
        <br />
        {new Date(d.payeeLe!).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
      </p>
      <table>
        <tbody>
          {(
            [
              ["Bénéficiaire", d.demandeur.nom],
              ["Service", d.service],
              ["Motif", d.motif],
              ["Détail", d.detail],
              ["Validé par", d.decideePar],
              ["Payé par", d.payeePar],
              ["Payé avec", d.moyen],
            ] as const
          )
            .filter(([, v]) => v)
            .map(([nom, valeur]) => (
              <tr key={nom}>
                <td>{nom}</td>
                <td>{valeur}</td>
              </tr>
            ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Montant</th>
            <th>{formaterF(d.montant)}</th>
          </tr>
        </tfoot>
      </table>
      <div className="visas">
        <div>Le bénéficiaire</div>
        <div>La caisse</div>
      </div>
    </section>
  );
}
