import { useState } from "react";

import { quitter, regler, retirer, synchroMaintenant } from "../magasin.ts";
import { date, Erreur, heure, useAction, type PropsEcran } from "../outils.tsx";
import { Connexion } from "./Acces.tsx";

export function Reglages({ etat, vue }: PropsEcran) {
  const { enCours, erreur, lancer } = useAction();
  const [garde, definirGarde] = useState(false);
  const [aRetirer, definirARetirer] = useState<string | null>(null);
  const depassement = etat.entreprise!.depassement;
  if (vue.sessionFinie) return <Connexion />;
  return (
    <>
      <nav className="rang" aria-label="Compte">
        <a className="bouton creux pousse" href="#activites">
          Mes activités
        </a>
        <a className="bouton creux pousse" href="#personnel">
          Mon personnel
        </a>
      </nav>
      <div className="serre">
        <h1>{etat.attente > 0 ? `${etat.attente} opération${etat.attente > 1 ? "s" : ""} à envoyer` : "Tout est à jour"}</h1>
        {etat.derniereSynchro && (
          <p className="doux">
            Dernière synchronisation : {date(etat.derniereSynchro)} à {heure(etat.derniereSynchro)}
          </p>
        )}
      </div>
      <button className="bouton large" disabled={vue.enCours} onClick={() => void synchroMaintenant()}>
        {vue.enCours ? "Synchronisation…" : "Synchroniser maintenant"}
      </button>
      {vue.enLigne === false && (
        <p className="message">Pas d’Internet. Continuez à travailler : tout est gardé ici et partira tout seul.</p>
      )}
      <Erreur texte={erreur ?? vue.erreur} />
      {etat.refus.length > 0 && (
        <p className="message">
          {etat.refus.length} opération{etat.refus.length > 1 ? "s ont été refusées" : " a été refusée"} par le serveur :{" "}
          {etat.refus[0]!.raison}
        </p>
      )}
      <fieldset disabled={enCours}>
        <legend>
          <h2>Quand une caisse a fini sa part du stock</h2>
        </legend>
        {(
          [
            ["bloquer", "Bloquer la vente : le stock reste juste"],
            ["avertir", "Avertir, mais laisser vendre"],
          ] as const
        ).map(([valeur, texte]) => (
          <label key={valeur} className="option">
            <input
              type="radio"
              name="depassement"
              checked={depassement === valeur}
              onChange={() => void lancer(() => regler({ depassement: valeur }))}
            />
            {texte}
          </label>
        ))}
      </fieldset>
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void lancer(async () => {
            await regler({ telephone: String(f.get("telephone")), adresse: String(f.get("adresse")) });
            definirGarde(true);
          });
        }}
        onChange={() => definirGarde(false)}
      >
        <h2>En haut de vos tickets</h2>
        <label className="champ">
          Téléphone du magasin
          <input name="telephone" type="tel" maxLength={40} defaultValue={etat.entreprise!.telephone ?? ""} />
        </label>
        <label className="champ">
          Adresse
          <input name="adresse" maxLength={160} placeholder="Yopougon, face à la pharmacie" defaultValue={etat.entreprise!.adresse ?? ""} />
        </label>
        <button className="bouton creux" disabled={enCours}>
          Enregistrer
        </button>
        {garde && <p role="status">C’est enregistré.</p>}
      </form>
      <section className="pile">
        <h2>Vos appareils</h2>
        <ul className="liste">
          {etat.appareils.map((a) => (
            <li key={a.id}>
              <div className="pousse">
                {a.nom}
                <p className="doux">{a.id === etat.appareilId ? "Cet appareil" : `Vu le ${date(a.vuLe)} à ${heure(a.vuLe)}`}</p>
              </div>
              {a.id !== etat.appareilId && aRetirer !== a.id && (
                <button className="bouton creux" onClick={() => definirARetirer(a.id)}>
                  Retirer
                </button>
              )}
              {aRetirer === a.id && (
                <div className="message">
                  <p>Retirez-le seulement s’il est perdu ou ne sert plus. Son stock revient à vos autres appareils.</p>
                  <button className="bouton creux" disabled={enCours} onClick={() => void lancer(() => retirer(a.id))}>
                    Oui, retirer
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <button className="lien" disabled={enCours} onClick={() => void lancer(quitter)}>
        Se déconnecter de cet appareil
      </button>
    </>
  );
}
