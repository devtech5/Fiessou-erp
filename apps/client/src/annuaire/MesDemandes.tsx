import { STATUTS_DEVIS } from "@fiessou/noyau";

import { api } from "../api.ts";
import { date, Erreur, useAction } from "../outils.tsx";
import { CONNEXION, INSCRIPTION } from "../public/adresses.ts";
import { Lien } from "../public/Lien.tsx";
import { Attente, useLecture } from "./commun.tsx";
import { versFiche, versRecherche } from "./navigation.ts";
import { garderRetour } from "./retour.ts";

export function MesDemandes({ connecte }: { connecte: boolean | null }) {
  return (
    <main className="ann-large ann-corps ann-etroit">
      <h1>Mes demandes de devis</h1>
      {connecte === false ? (
        <section className="ann-bloc ann-inviter">
          <h2>Connectez-vous pour suivre vos demandes</h2>
          <p>Vous y verrez la réponse de chaque entreprise.</p>
          <div className="rang">
            <a className="bouton" href={CONNEXION} onClick={() => garderRetour()}>
              Se connecter
            </a>
            <a className="bouton creux" href={INSCRIPTION} onClick={() => garderRetour()}>
              Créer mon compte
            </a>
          </div>
        </section>
      ) : (
        connecte && <Liste />
      )}
    </main>
  );
}

function Liste() {
  const lecture = useLecture("demandes", api.annuaire.demandes);
  const { enCours, erreur, lancer } = useAction();
  const demandes = lecture.donnees;
  return (
    <>
      <Attente lecture={lecture} />
      <Erreur texte={erreur} />
      {demandes?.length === 0 && (
        <div className="ann-vide">
          <h2>Vous n’avez pas encore demandé de devis</h2>
          <p>Ouvrez la page d’une entreprise, puis « Demander un devis ».</p>
          <Lien className="bouton" href={versRecherche({ rubrique: "entreprises" })}>
            Trouver une entreprise
          </Lien>
        </div>
      )}
      <ul className="ann-demandes">
        {demandes?.map((d) => (
          <li key={d.id} className="ann-bloc">
            <div className="entre">
              <h2>
                <Lien href={versFiche(d.entreprise.id)}>{d.entreprise.nom}</Lien>
              </h2>
              <span className={`ann-statut ${d.statut}`}>{STATUTS_DEVIS[d.statut]}</span>
            </div>
            <p className="doux">
              {d.service ?? "Autre besoin"}, le {date(d.creeLe)}
            </p>
            <p className="ann-texte">{d.besoin}</p>
            {d.reponse && (
              <p className="ann-reponse">
                <strong>Réponse : </strong>
                {d.reponse}
              </p>
            )}
            {d.statut === "acceptee" && !d.reponse && <p className="ann-reponse">L’entreprise a votre numéro et vous rappelle.</p>}
            {d.statut === "attente" && (
              <button
                className="lien"
                disabled={enCours}
                onClick={() => void lancer(async () => lecture.recevoir(await api.annuaire.annuler(d.id)))}
              >
                Annuler la demande
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
