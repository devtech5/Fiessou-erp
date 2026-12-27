import { useState } from "react";

import { formaterF, MOTIF_AVANCE, nouvelId, type Bureau, type Collegue, type Entreprise } from "@fiessou/noyau";

import { noter, noterTout } from "../../magasin.ts";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { ChoixCollegue } from "./ChoixCollegue.tsx";
import { PayerAvec } from "./commun.tsx";

/** Qui doit encore quoi. Une avance baisse quand on la retient sur un salaire. */
export function Avances({ etat }: PropsEcran) {
  const [donne, definirDonne] = useState(false);
  const [retient, definirRetient] = useState<string | null>(null);
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <p>Ce service n’est pas ouvert pour cette activité.</p>;
  if (donne) return <Donner bureau={bureau} entreprise={e} fermer={() => definirDonne(false)} />;
  const donnees = bureau.demandes.filter((d) => d.genre === "avance" && d.statut === "payee");
  return (
    <>
      <div className="serre">
        <h1>Avances au personnel</h1>
        <p>
          {bureau.avances.length === 0
            ? "Personne ne doit d’avance."
            : `Encore à retenir : ${formaterF(bureau.avances.reduce((s, a) => s + a.reste, 0))}.`}
        </p>
      </div>
      {e.role === "comptable" ? (
        <a className="bouton large" href="#demandes-nouvelle">
          Demander une avance pour quelqu’un
        </a>
      ) : (
        <button className="bouton large" onClick={() => definirDonne(true)}>
          Donner une avance
        </button>
      )}
      {bureau.avances.length > 0 && (
        <ul className="liste">
          {bureau.avances.map((a) => (
            <li key={a.id}>
              <span className="pousse">{a.nom}</span>
              <b>{formaterF(a.reste)}</b>
              {retient === a.id ? (
                <Retenir avance={a} fermer={() => definirRetient(null)} />
              ) : (
                <button className="bouton creux" aria-label={`Noter une retenue pour ${a.nom}`} onClick={() => definirRetient(a.id)}>
                  Noter une retenue
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {e.role === "proprietaire" && (
        <p className="doux">En payant un salaire depuis la fiche d’une personne, Fiessou propose de lui-même la retenue.</p>
      )}
      {donnees.length > 0 && (
        <section className="pile">
          <h2>Avances données</h2>
          <ul className="liste">
            {donnees.map((d) => (
              <li key={d.id}>
                <div className="pousse">
                  <a href={`#demande-${d.id}`}>{d.demandeur.nom}</a>
                  <p className="doux">
                    {date(d.payeeLe!)}, {d.moyen}
                  </p>
                </div>
                <b>{formaterF(d.montant)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Retenir({ avance, fermer }: { avance: Bureau["avances"][number]; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="gestes"
      onSubmit={(e) => {
        e.preventDefault();
        const montant = entier(new FormData(e.currentTarget).get("montant"));
        void lancer(async () => {
          if (montant === 0) throw new Error("Tapez le montant retenu.");
          if (montant > avance.reste) throw new Error(`${avance.nom} ne doit plus que ${formaterF(avance.reste)}.`);
          await noter("avance.retenue", { personne: { id: avance.id, nom: avance.nom }, montant });
          fermer();
        });
      }}
    >
      <label className="champ">
        Retenu sur son salaire, en F
        <input name="montant" inputMode="numeric" autoComplete="off" defaultValue={avance.reste} required />
      </label>
      <Erreur texte={erreur} />
      <div className="deux">
        <button className="bouton" disabled={enCours}>
          Enregistrer
        </button>
        <button type="button" className="bouton creux" onClick={fermer}>
          Annuler
        </button>
      </div>
    </form>
  );
}

/** La direction donne l'argent elle-même : demande, accord et paiement se notent d'un coup. */
function Donner({ bureau, entreprise, fermer }: { bureau: Bureau; entreprise: Entreprise; fermer: () => void }) {
  // Un gérant ne se donne pas d'avance à lui-même.
  const equipe = entreprise.equipe.filter((c) => c.payeeIci && (entreprise.role === "proprietaire" || c.id !== entreprise.moi?.id));
  const [qui, definirQui] = useState<Collegue | null>(null);
  const [montant, definirMontant] = useState(0);
  const { enCours, erreur, lancer } = useAction();
  return (
    <>
      <h1>Donner une avance</h1>
      {equipe.length === 0 ? (
        <p>Ajoutez d’abord votre personnel, dans Personnel.</p>
      ) : (
        <>
          <ChoixCollegue titre="À qui ?" equipe={equipe} choisi={qui} choisir={definirQui} />
          <label className="champ">
            Montant en F
            <input
              className="montant"
              inputMode="numeric"
              autoComplete="off"
              value={montant || ""}
              onChange={(e) => definirMontant(entier(e.target.value))}
            />
          </label>
          <h2>Payé avec quoi ?</h2>
          <Erreur texte={erreur} />
          <PayerAvec
            bureau={bureau}
            montant={montant}
            occupe={enCours}
            payer={(moyen) =>
              void lancer(async () => {
                if (!qui) throw new Error("Choisissez la personne.");
                if (montant === 0) throw new Error("Tapez le montant.");
                const demande = {
                  demandeId: nouvelId(),
                  genre: "avance",
                  motif: MOTIF_AVANCE,
                  montant,
                  demandeur: { id: qui.id, nom: qui.nom },
                } as const;
                const { demandeId, demandeur } = demande;
                await noterTout([
                  { type: "demande.faite", corps: { ...demande, service: qui.service } },
                  { type: "demande.decidee", corps: { demandeId, demandeur, accord: true } },
                  { type: "demande.payee", corps: { ...demande, moyen } },
                ]);
                fermer();
              })
            }
          />
        </>
      )}
      <button className="lien" onClick={fermer}>
        Retour
      </button>
    </>
  );
}
