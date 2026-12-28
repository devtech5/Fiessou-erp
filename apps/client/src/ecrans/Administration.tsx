import { useEffect, useState } from "react";

import {
  aVerifier,
  DUREES,
  formaterF,
  nomAchat,
  PAIEMENTS,
  prixLicence,
  TAILLES,
  type Administration as Donnees,
  type CommandeAdmin,
  type Offre,
  type Taille,
} from "@fiessou/noyau";

import { api } from "../api.ts";
import { date, entier, Erreur, useAction } from "../outils.tsx";
import { usePreuve } from "./Protection.tsx";

const TOUTES = Object.keys(TAILLES) as Taille[];

/** Réservée aux administrateurs de Fiessou : l'argent reçu et les prix. */
export function Administration() {
  const [d, definir] = useState<Donnees | null>(null);
  const [recu, definirRecu] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const { tenter, preuve } = usePreuve();
  useEffect(() => void lancer(async () => definir(await api.administration.lire())), []);
  if (preuve) return preuve;
  const retour = <a className="retour" href="#activites">Retour à mes activités</a>;
  if (!d)
    return (
      <>
        <h1>Administration de Fiessou</h1>
        <Erreur texte={erreur} />
        {retour}
      </>
    );
  const attente = d.commandes.filter((c) => c.statut === "attente");
  const passees = d.commandes.filter((c) => c.statut !== "attente");
  const faire = (action: () => Promise<Donnees>, texte: string) =>
    lancer(() =>
      tenter(async () => {
        definir(await action());
        definirRecu(texte);
      }),
    );
  return (
    <>
      <h1>Administration de Fiessou</h1>
      {recu && (
        <p className="message bien" role="status">
          {recu}
        </p>
      )}
      <Erreur texte={erreur} />
      <section className="pile">
        <h2>Paiements à vérifier</h2>
        {attente.length === 0 && <p className="doux">Aucune commande n’attend.</p>}
        <ul className={attente.length ? "liste" : ""}>
          {attente.map((c) => (
            <Attente
              key={c.id}
              c={c}
              occupe={enCours}
              valider={() =>
                faire(
                  () => api.administration.commande(c.id, "valider"),
                  c.achat.genre === "licence" ? `Code créé et envoyé à ${c.client}.` : `C’est en place chez ${c.client}.`,
                )
              }
              annuler={() => faire(() => api.administration.commande(c.id, "annuler"), `La commande ${c.reference} est annulée.`)}
            />
          ))}
        </ul>
      </section>
      <Prix offre={d.offre} occupe={enCours} enregistrer={(o) => faire(() => api.administration.offre(o), "Les nouveaux prix sont en place.")} />
      {passees.length > 0 && (
        <section className="pile">
          <h2>Dernières commandes</h2>
          <ul className="liste">
            {passees.map((c) => (
              <li key={c.id}>
                <div className="pousse">
                  {c.client}, {c.activite}
                  <p className="doux">
                    {c.reference}, {nomAchat(c.achat)}, {PAIEMENTS[c.paiement]}, le {date(c.payeeLe ?? c.creeLe)}
                  </p>
                </div>
                <div>
                  <b>{formaterF(c.montant)}</b>
                  <p className="doux">{c.statut === "annulee" ? "Annulée" : c.activeeLe ? "Activée" : "Code envoyé"}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {retour}
    </>
  );
}

function Attente({ c, occupe, valider, annuler }: { c: CommandeAdmin; occupe: boolean; valider: () => void; annuler: () => void }) {
  const [sur, definirSur] = useState(false);
  return (
    <li>
      <div className="pousse">
        {c.client}, {c.activite}
        <p className="doux">
          {c.reference}, {nomAchat(c.achat)}, {PAIEMENTS[c.paiement]}
          <span className="bloc">{c.contact}</span>
        </p>
      </div>
      <b>{formaterF(c.montant)}</b>
      {!aVerifier(c.paiement) ? (
        <p className="doux pleine">L’opérateur confirme ce paiement tout seul.</p>
      ) : sur ? (
        <div className="message pleine pile">
          <p>
            Avez-vous bien reçu {formaterF(c.montant)} de {c.client} ? On ne revient pas en arrière.
          </p>
          <button className="bouton" disabled={occupe} onClick={valider}>
            {c.achat.genre === "licence" ? "Oui, créer le code" : "Oui, argent reçu"}
          </button>
          <button className="lien" onClick={() => definirSur(false)}>
            Pas encore
          </button>
        </div>
      ) : (
        <div className="rang pleine">
          <button className="bouton creux" onClick={() => definirSur(true)}>
            Argent reçu
          </button>
          <button className="lien" disabled={occupe} onClick={annuler}>
            Annuler la commande
          </button>
        </div>
      )}
    </li>
  );
}

/** « 5,5 » mois se garde en dixièmes : 55. */
const dixiemes = (texte: string) => Math.round(Number(texte.replace(",", ".")) * 10);
const enMois = (d: number) => String(d / 10).replace(".", ",");

function Prix({ offre: o, occupe, enregistrer }: { offre: Offre; occupe: boolean; enregistrer: (o: Offre) => void }) {
  return (
    <form
      className="pile"
      // Une fois enregistrés, les champs reprennent les nouveaux prix.
      key={JSON.stringify(o)}
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const n = (nom: string) => entier(f.get(nom));
        const formule = (t: Taille) => ({
          parMois: n(`prix-${t}`),
          inclus: n(`inclus-${t}`),
          plafond: String(f.get(`plafond-${t}`)).trim() ? n(`plafond-${t}`) : null,
        });
        enregistrer({
          formules: { solo: formule("solo"), equipe: formule("equipe"), entreprise: formule("entreprise") },
          dixiemes: { 1: 10, 6: dixiemes(String(f.get("duree-6"))), 12: dixiemes(String(f.get("duree-12"))) },
          acces: o.acces.map((a) => ({ ...a, parMois: n(`acces-${a.nombre}`) })),
        });
      }}
    >
      <div className="serre">
        <h2>Prix</h2>
        <p className="doux">Un changement vaut pour les prochains achats. Les licences déjà payées ne bougent pas.</p>
      </div>
      {TOUTES.map((t) => (
        <fieldset key={t} className="carte pile">
          <legend>
            <strong>{TAILLES[t].nom}</strong>
          </legend>
          <label className="champ">
            Prix par mois, en F
            <input name={`prix-${t}`} inputMode="numeric" required defaultValue={o.formules[t].parMois} />
          </label>
          <div className="deux">
            <label className="champ">
              Utilisateurs inclus
              <input name={`inclus-${t}`} inputMode="numeric" required defaultValue={o.formules[t].inclus} />
            </label>
            <label className="champ">
              Maximum
              <input name={`plafond-${t}`} inputMode="numeric" placeholder="Sans limite" defaultValue={o.formules[t].plafond ?? ""} />
            </label>
          </div>
          <p className="doux">
            {DUREES[6]} : {formaterF(prixLicence(o, t, 6))}. {DUREES[12]} : {formaterF(prixLicence(o, t, 12))}.
          </p>
        </fieldset>
      ))}
      <div className="deux">
        <label className="champ">
          6 mois se paient (mois)
          <input name="duree-6" inputMode="decimal" pattern="[0-9]+([.,][0-9])?" required defaultValue={enMois(o.dixiemes[6])} />
        </label>
        <label className="champ">
          1 an se paie (mois)
          <input name="duree-12" inputMode="decimal" pattern="[0-9]+([.,][0-9])?" required defaultValue={enMois(o.dixiemes[12])} />
        </label>
      </div>
      <h2>Utilisateurs en plus, par mois</h2>
      {o.acces.map((a) => (
        <label key={a.nombre} className="champ">
          {a.nombre === 1 ? "1 utilisateur" : `${a.nombre} utilisateurs`}, en F
          <input name={`acces-${a.nombre}`} inputMode="numeric" required defaultValue={a.parMois} />
        </label>
      ))}
      <button className="bouton large" disabled={occupe}>
        Enregistrer les prix
      </button>
    </form>
  );
}
