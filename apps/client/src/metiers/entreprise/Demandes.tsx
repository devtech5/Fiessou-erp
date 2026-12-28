import { useState } from "react";
import { createPortal } from "react-dom";

import {
  formaterF,
  MOTIF_AVANCE,
  MOTIFS_ACHAT,
  nomDeFiche,
  nouvelId,
  statutDe,
  type Bureau,
  type Collegue,
  type Demande,
  type Entreprise,
  type Etat,
  type Moyen,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { EnTete } from "../../ecrans/Ticket.tsx";
import { date, entier, Erreur, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { enCours, EtatDemande, PayerAvec, peutDecider, peutPayer } from "./commun.tsx";
import { ChoixCollegue } from "./ChoixCollegue.tsx";

/** Demande, approbation, décaissement : ce qui attend d'abord, puis l'historique. */
export function Demandes({ etat, argument }: PropsEcran) {
  const [nouvelle, definirNouvelle] = useState(argument === "nouvelle");
  const { entreprise: e, bureau } = etat;
  if (!bureau || !e) return <p>Ce service n’est pas ouvert pour cette activité.</p>;
  if (nouvelle) {
    const fermer = () => definirNouvelle(false);
    return (
      <>
        <h1>Demande de bon de caisse</h1>
        <Demander etat={etat} fait={fermer} />
        <button className="retour" onClick={fermer}>
          Retour
        </button>
      </>
    );
  }
  const ouvertes = bureau.demandes.filter(enCours);
  const finies = bureau.demandes.filter((d) => !enCours(d));
  return (
    <>
      <h1>Bon de caisse</h1>
      <button className="bouton large" onClick={() => definirNouvelle(true)}>
        Demander un bon
      </button>
      <section className="pile">
        <h2>En cours</h2>
        <ListeDemandes demandes={ouvertes} entreprise={e} bureau={bureau} vide="Aucun bon en cours." />
      </section>
      {finies.length > 0 && (
        <section className="pile">
          <h2>Bons traités</h2>
          <ListeDemandes demandes={finies} entreprise={e} bureau={bureau} vide="" />
        </section>
      )}
    </>
  );
}

/** L'employé demande pour lui. La direction et la comptable peuvent aussi écrire pour quelqu'un qui n'a pas de téléphone. */
export function Demander({ etat, fait }: { etat: Etat; fait: () => void }) {
  const entreprise = etat.entreprise!;
  const projets = etat.fiches.filter((f) => f.registre === "projets" && !statutDe(f)?.clos);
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
          if (!qui) throw new Error("Choisissez le bénéficiaire.");
          if (montant === 0) throw new Error("Indiquez le montant.");
          const projet = projets.find((x) => x.id === f.get("projet"));
          await noter("demande.faite", {
            demandeId: nouvelId(),
            genre,
            motif: genre === "avance" ? MOTIF_AVANCE : String(f.get("motif")),
            detail: String(f.get("detail") ?? ""),
            montant,
            demandeur: { id: qui.id, nom: qui.nom },
            service: qui.service,
            projet: projet ? { id: projet.id, nom: nomDeFiche(projet) } : null,
          });
          fait();
        });
      }}
    >
      {pourAutrui && <ChoixCollegue titre="Bénéficiaire" equipe={equipe} choisi={qui} choisir={definirQui} />}
      {qui?.payeeIci && (
        <div className="onglets" role="group" aria-label="Genre de demande">
          <button type="button" aria-pressed={genre === "achat"} onClick={() => definirGenre("achat")}>
            Dépense de service
          </button>
          <button type="button" aria-pressed={genre === "avance"} onClick={() => definirGenre("avance")}>
            Avance sur salaire
          </button>
        </div>
      )}
      {genre === "achat" ? (
        <>
          <label className="champ">
            Nature de la dépense
            <select name="motif">
              {MOTIFS_ACHAT.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="champ">
            Motif
            <input name="detail" required pattern=".*\S.*" maxLength={300} placeholder="Livraison à Bouaké" autoComplete="off" />
          </label>
          {projets.length > 0 && (
            <label className="champ">
              Projet (facultatif)
              <select name="projet">
                <option value="">Aucun</option>
                {projets.map((x) => (
                  <option key={x.id} value={x.id}>
                    {nomDeFiche(x)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      ) : (
        <p className="doux">L’avance sera retenue sur le prochain bulletin de paie.</p>
      )}
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={occupe}>
        Soumettre le bon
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
              {d.statut === "refusee" && d.raison && <p>Motif du refus : {d.raison}</p>}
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
            Motif du refus, communiqué à {d.demandeur.nom}
            <input name="raison" maxLength={300} autoComplete="off" placeholder="Facultatif" />
          </label>
          <button className="bouton" disabled={occupe}>
            Refuser le bon
          </button>
          {annulerLien}
        </form>
      ) : ouvert === "paiement" ? (
        <>
          <h2>Décaisser {formaterF(d.montant)} : quel compte ?</h2>
          <PayerAvec bureau={bureau} montant={d.montant} occupe={occupe} payer={payer} />
          {annulerLien}
        </>
      ) : (
        <>
          {decide && (
            <div className="deux">
              <button className="bouton" disabled={occupe} onClick={() => decider(true)}>
                Approuver
              </button>
              <button className="bouton creux" disabled={occupe} onClick={() => definirOuvert("refus")}>
                Refuser
              </button>
            </div>
          )}
          {paie && (
            <button className="bouton" onClick={() => definirOuvert("paiement")}>
              Décaisser
            </button>
          )}
          {sienne && (
            <button className="lien" disabled={occupe} onClick={() => void lancer(() => noter("demande.annulee", lien))}>
              Annuler mon bon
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
  const retour = <a href="#demandes">Tous les bons</a>;
  if (!d || !e || !bureau)
    return (
      <>
        <p>Ce bon est introuvable sur cet appareil.</p>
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
            {d.projet && `, projet ${d.projet.nom}`}
          </p>
        </li>
        {d.decideePar && (
          <li>
            {d.statut === "refusee" ? "Refusé" : "Approuvé"} par {d.decideePar}
            {d.raison && <p className="doux">{d.raison}</p>}
          </li>
        )}
        {d.payeeLe !== null && (
          <li>
            Décaissé par {d.payeePar}, {d.moyen}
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
            Imprimer le bon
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
      <EnTete entreprise={entreprise} />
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
              ["Nature", d.motif],
              ["Motif", d.detail],
              ["Projet", d.projet?.nom],
              ["Approuvé par", d.decideePar],
              ["Décaissé par", d.payeePar],
              ["Mode de règlement", d.moyen],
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
