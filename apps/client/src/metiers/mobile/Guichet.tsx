import { useState } from "react";

import {
  formaterF,
  MOYENS,
  normaliserTelephone,
  nouvelId,
  RESEAUX,
  TRANSACTIONS,
  type GenreTransaction,
  type Reseau,
  type Transaction,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { entier, Erreur, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { GESTION } from "../ecran.ts";

const GENRES = Object.keys(TRANSACTIONS) as GenreTransaction[];

/** Le comptoir : une transaction se note en quatre gestes, même sans Internet. */
export function Guichet({ etat }: PropsEcran) {
  const { mobile, entreprise } = etat;
  if (!mobile) return <p>Ce module n’est pas ouvert pour cette activité.</p>;
  const { role } = entreprise!;
  const responsable = GESTION.includes(role);
  const attente = mobile.transactions.filter((t) => t.statut === "attente");
  const autres = mobile.transactions.filter((t) => t.statut !== "attente");
  return (
    <>
      <h1>Guichet</h1>
      {attente.length > 0 && (
        <section className="pile">
          <h2>En attente d’accord ({attente.length})</h2>
          <ul className="liste">
            {attente.map((t) => (
              <Ligne key={t.id} t={t} responsable={responsable} />
            ))}
          </ul>
        </section>
      )}
      {/* Un client attend devant l’agent : l’accord passe avant la saisie. */}
      {role !== "comptable" && <Saisie etat={etat} />}
      <section className="pile">
        <h2>Aujourd’hui</h2>
        {autres.length === 0 ? (
          <p className="doux">Aucune transaction pour le moment.</p>
        ) : (
          <ul className="liste">
            {autres.map((t) => (
              <Ligne key={t.id} t={t} responsable={responsable} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

type Faite = { genre: GenreTransaction; reseau: Reseau; montant: number; attend: boolean };

function Saisie({ etat }: Pick<PropsEcran, "etat">) {
  const { reglages, soldes, ouvert } = etat.mobile!;
  const actifs = RESEAUX.filter((r) => reglages.reseaux[r].actif);
  const [genre, definirGenre] = useState<GenreTransaction>("depot");
  const [reseau, definirReseau] = useState<Reseau | null>(null);
  const [faite, definirFaite] = useState<Faite | null>(null);
  const { enCours, erreur, lancer } = useAction();
  if (faite) return <Suite {...faite} suivante={() => definirFaite(null)} />;
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          if (!reseau) throw new Error("Choisissez le réseau.");
          const montant = entier(f.get("montant"));
          if (montant === 0) throw new Error("Saisissez le montant.");
          const saisi = String(f.get("numero")).trim();
          const numero = genre === "facture" ? saisi : normaliserTelephone(saisi);
          if (!numero) throw new Error("Donnez un numéro mobile à 10 chiffres.");
          const attend = etat.entreprise!.role === "vendeur" && reglages.plafond !== null && montant > reglages.plafond;
          await noter("mobile.transaction", {
            transactionId: nouvelId(),
            genre,
            reseau,
            montant,
            client: { numero, nom: String(f.get("nom")) },
            reference: String(f.get("reference")),
            aValider: attend,
          });
          definirFaite({ genre, reseau, montant, attend });
        });
      }}
    >
      <p className="doux">Faites la transaction dans l’application de l’opérateur, puis notez-la ici. Fiessou n’envoie pas d’argent.</p>
      <div className="choix" role="group" aria-label="Type de transaction">
        {GENRES.map((g) => (
          <button key={g} type="button" className="option-guichet" aria-pressed={genre === g} onClick={() => definirGenre(g)}>
            {TRANSACTIONS[g].nom}
          </button>
        ))}
      </div>
      <div className="choix" role="group" aria-label="Réseau">
        {actifs.map((r) => (
          <button key={r} type="button" className="option-guichet" aria-pressed={reseau === r} onClick={() => definirReseau(r)}>
            {MOYENS[r]}
            {soldes && ouvert && <span className="doux">{formaterF(soldes.find((s) => s.moyen === r)!.montant)}</span>}
          </button>
        ))}
      </div>
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      <label className="champ">
        {genre === "facture" ? "Numéro du contrat ou de la facture" : genre === "transfert" ? "Numéro qui reçoit" : "Numéro du client"}
        <input name="numero" inputMode={genre === "facture" ? "text" : "tel"} autoComplete="off" maxLength={40} required />
      </label>
      <details>
        <summary>Ajouter un nom ou une référence</summary>
        <div className="pile">
          <label className="champ">
            Nom du client
            <input name="nom" maxLength={160} autoComplete="off" />
          </label>
          <label className="champ">
            Référence donnée par l’opérateur
            <input name="reference" maxLength={60} autoComplete="off" />
          </label>
        </div>
      </details>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
    </form>
  );
}

/** Ce que l'agent fait de ses mains juste après : c'est là que l'on se trompe. */
function Suite({ genre, reseau, montant, attend, suivante }: Faite & { suivante: () => void }) {
  return (
    <>
      {attend ? (
        <div className="message" role="status">
          <h2>Attendez l’accord du responsable</h2>
          <p>
            {TRANSACTIONS[genre].nom} de {formaterF(montant)} sur {MOYENS[reseau]} : ce montant dépasse votre plafond. Ne faites rien avant
            son accord.
          </p>
        </div>
      ) : (
        <div className="message bien" role="status">
          <h2>{TRANSACTIONS[genre].nom} enregistré</h2>
          <p>
            {TRANSACTIONS[genre].entre ? "Espèces à recevoir du client" : "Espèces à remettre au client"} : {formaterF(montant)}
          </p>
        </div>
      )}
      <button className="bouton large" onClick={suivante}>
        Transaction suivante
      </button>
    </>
  );
}

const STATUTS = { attente: "à approuver", faite: "", refusee: "refusée", annulee: "annulée" } as const;

/** Un numéro ivoirien se lit deux chiffres par deux chiffres. */
const lisible = (numero: string) => numero.replace(/^\+225(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/, "$1 $2 $3 $4 $5");

export function Ligne({ t, responsable, jour }: { t: Transaction; responsable: boolean; jour?: string }) {
  const [annuler, definirAnnuler] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const decider = (accord: boolean) => void lancer(() => noter("mobile.decidee", { transactionId: t.id, accord }));
  const sans = t.statut === "refusee" || t.statut === "annulee";
  return (
    <li>
      <div className="pousse">
        {TRANSACTIONS[t.genre].nom}, {MOYENS[t.reseau]}
        <p className="doux">{[lisible(t.client), t.nom, t.reference && `réf. ${t.reference}`].filter(Boolean).join(", ")}</p>
        <p className="doux">
          {[jour, heure(t.le), t.auteur, t.numero, t.accordee && t.statut === "faite" ? "approuvée" : STATUTS[t.statut], t.motif]
            .filter(Boolean)
            .join(", ")}
        </p>
      </div>
      {sans ? (
        <s>{formaterF(t.montant)}</s>
      ) : (
        <b>
          {TRANSACTIONS[t.genre].entre ? "+ " : "− "}
          {formaterF(t.montant)}
        </b>
      )}
      {responsable && t.statut === "attente" && (
        <div className="rang pleine">
          <button className="bouton" disabled={enCours} onClick={() => decider(true)}>
            Approuver
          </button>
          <button className="bouton creux" disabled={enCours} onClick={() => decider(false)}>
            Refuser
          </button>
        </div>
      )}
      {responsable && t.statut === "faite" && !annuler && (
        <button className="lien" aria-label={`Annuler ${TRANSACTIONS[t.genre].nom} ${t.numero ?? ""}`} onClick={() => definirAnnuler(true)}>
          Annuler
        </button>
      )}
      {annuler && t.statut === "faite" && (
        <form
          className="pile pleine"
          onSubmit={(e) => {
            e.preventDefault();
            const motif = String(new FormData(e.currentTarget).get("motif"));
            void lancer(() => noter("mobile.annulee", { transactionId: t.id, motif }));
          }}
        >
          <p className="doux">Annulez aussi la transaction chez l’opérateur : ici, seuls vos soldes sont corrigés.</p>
          <label className="champ">
            Motif de l’annulation
            <input name="motif" required pattern=".*\S.*" maxLength={160} autoComplete="off" />
          </label>
          <div className="rang">
            <button className="bouton" disabled={enCours}>
              Annuler la transaction
            </button>
            <button type="button" className="lien" onClick={() => definirAnnuler(false)}>
              Retour
            </button>
          </div>
        </form>
      )}
      {erreur && (
        <div className="pleine">
          <Erreur texte={erreur} />
        </div>
      )}
    </li>
  );
}
