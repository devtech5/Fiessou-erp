import { useState } from "react";

import { METIERS, peutOuvrirGuichet, TAILLES, type Metier, type Taille } from "@fiessou/noyau";

import { quitter, regler, retirer, synchroMaintenant } from "../magasin.ts";
import { date, Erreur, heure, useAction, type PropsEcran } from "../outils.tsx";
import { aUnCode, retirerCode } from "../verrou.ts";
import { Connexion } from "./Acces.tsx";
import { Choix } from "./Activites.tsx";
import { NouveauCode } from "./Verrou.tsx";

export function Parametres({ etat, vue }: PropsEcran) {
  const patron = etat.entreprise!.role === "proprietaire";
  if (vue.sessionFinie) return <Connexion />;
  return (
    <>
      <h1>Paramètres</h1>
      <ul className="liste liens">
        {patron && (
          <li>
            <a href="#activite">
              Mon activité
              <span className="doux bloc">Nom, métier, adresse, règle du stock</span>
            </a>
          </li>
        )}
        {patron && (
          <li>
            <a href="#marque">
              Identité visuelle
              <span className="doux bloc">Logo, slogan, couleurs, invitation du personnel</span>
            </a>
          </li>
        )}
        {patron && etat.entreprise!.licence && (
          <li>
            <a href="#licence">
              Licence
              <span className="doux bloc">Formule, utilisateurs, prolongation, code</span>
            </a>
          </li>
        )}
        <li>
          <a href="#synchro">
            Synchronisation et appareils
            <span className="doux bloc">{etat.attente > 0 ? `${etat.attente} à envoyer` : "Tout est à jour"}</span>
          </a>
        </li>
        <li>
          <a href="#securite">
            Sécurité
            <span className="doux bloc">Double facteur, mot de passe, numéro, appareils</span>
          </a>
        </li>
        <li>
          <a href="#installer">
            Installer Fiessou
            <span className="doux bloc">Une icône sur ce téléphone ou cet ordinateur</span>
          </a>
        </li>
        <li>
          <a href="#compte">
            Mon compte
            <span className="doux bloc">Code court, déconnexion</span>
          </a>
        </li>
        <li>
          <a href="#activites">
            Mes activités
            <span className="doux bloc">Changer d’activité, ou en ajouter une</span>
          </a>
        </li>
      </ul>
    </>
  );
}

const Retour = () => <a className="retour" href="#parametres">Retour aux paramètres</a>;

export function Activite({ etat }: PropsEcran) {
  const { enCours, erreur, lancer } = useAction();
  const [garde, definirGarde] = useState(false);
  const e = etat.entreprise!;
  const [metier, definirMetier] = useState(e.metier);
  /** La formule achetée décide de la taille. */
  const sousLicence = !!e.licence && e.licence.jusqua !== null;
  return (
    <>
      <form
        className="pile"
        onChange={(ev) => {
          definirGarde(false);
          definirMetier(String(new FormData(ev.currentTarget).get("metier")) as Metier);
        }}
        onSubmit={(ev) => {
          ev.preventDefault();
          const f = new FormData(ev.currentTarget);
          const texte = (nom: string) => String(f.get(nom));
          void lancer(async () => {
            await regler({
              nom: texte("nom"),
              telephone: texte("telephone"),
              adresse: texte("adresse"),
              metier: texte("metier") as Metier,
              ...(!sousLicence && { taille: texte("taille") as Taille }),
              depassement: f.get("depassement") === "avertir" ? "avertir" : "bloquer",
              ...(peutOuvrirGuichet(metier) && { guichet: f.has("guichet") }),
            });
            definirGarde(true);
          });
        }}
      >
        <h1>Mon activité</h1>
        <label className="champ">
          Nom
          <input name="nom" required pattern=".*\S.*" maxLength={120} defaultValue={e.nom} />
        </label>
        <label className="champ">
          Téléphone, imprimé sur les tickets
          <input name="telephone" type="tel" maxLength={40} defaultValue={e.telephone ?? ""} />
        </label>
        <label className="champ">
          Adresse, imprimée sur les tickets
          <input name="adresse" maxLength={160} placeholder="Yopougon, face à la pharmacie" defaultValue={e.adresse ?? ""} />
        </label>
        <Choix titre="Que fait-elle ?" nom="metier" options={Object.entries(METIERS)} choisi={e.metier} />
        {peutOuvrirGuichet(metier) && (
          <label className="option">
            <input type="checkbox" name="guichet" defaultChecked={e.guichet} />
            <span>
              Je fais aussi du mobile money
              <span className="doux bloc">
                Ajoute Guichet, Réseaux et Point d’activité à cette boutique. Si vous l’enlevez, l’historique est gardé.
              </span>
            </span>
          </label>
        )}
        {sousLicence ? (
          <p>
            Formule {TAILLES[e.taille].nom}. <a href="#licence">Changer dans Licence</a>
          </p>
        ) : (
          <Choix
            titre="Combien êtes-vous ?"
            nom="taille"
            options={Object.entries(TAILLES).map(([k, t]) => [k, t.question])}
            choisi={e.taille}
          />
        )}
        <Choix
          titre="Quand une caisse a fini sa part du stock"
          nom="depassement"
          options={[
            ["bloquer", "Bloquer la vente : le stock reste juste"],
            ["avertir", "Avertir, mais laisser vendre"],
          ]}
          choisi={e.depassement}
        />
        <Erreur texte={erreur} />
        <button className="bouton large" disabled={enCours}>
          Enregistrer
        </button>
        {garde && <p role="status">C’est enregistré.</p>}
      </form>
      <Retour />
    </>
  );
}

export function Synchro({ etat, vue }: PropsEcran) {
  const { enCours, erreur, lancer } = useAction();
  const [aRetirer, definirARetirer] = useState<string | null>(null);
  const patron = etat.entreprise!.role === "proprietaire";
  if (vue.sessionFinie) return <Connexion />;
  return (
    <>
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
      <section className="pile">
        <h2>Les appareils de {etat.entreprise!.nom}</h2>
        <ul className="liste">
          {etat.appareils.map((a) => (
            <li key={a.id}>
              <div className="pousse">
                {a.nom}, {a.par}
                <p className="doux">{a.id === etat.appareilId ? "Cet appareil" : `Vu le ${date(a.vuLe)} à ${heure(a.vuLe)}`}</p>
              </div>
              {patron && a.id !== etat.appareilId && aRetirer !== a.id && (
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
      <Retour />
    </>
  );
}

export function MonCompte({ vue }: PropsEcran) {
  const [ouvert, definirOuvert] = useState(false);
  const [code, definirCode] = useState(aUnCode);
  const { enCours, erreur, lancer } = useAction();
  const compte = vue.compte!;
  if (vue.sessionFinie) return <Connexion />;
  const fermer = () => {
    definirOuvert(false);
    definirCode(aUnCode());
  };
  if (ouvert) {
    return (
      <>
        <NouveauCode fini={fermer} />
        <button className="retour" onClick={fermer}>
          Annuler
        </button>
      </>
    );
  }
  return (
    <>
      <h1>{compte.nom}</h1>
      <ul className="liste">
        {compte.email && (
          <li>
            <div className="pousse">
              E-mail
              <p className="doux">{compte.email}</p>
            </div>
          </li>
        )}
        <li>
          <div className="pousse">
            Numéro
            <p className="doux">{compte.telephone}</p>
          </div>
        </li>
        <li>
          <div className="pousse">
            Code court
            <p className="doux">{code ? "Demandé après 5 minutes sans toucher l’écran" : "Aucun code sur cet appareil"}</p>
          </div>
          <button className="bouton creux" aria-label="Choisir un code court" onClick={() => definirOuvert(true)}>
            {code ? "Changer" : "Choisir"}
          </button>
          {code && (
            <button
              className="lien"
              onClick={() => {
                retirerCode();
                definirCode(false);
              }}
            >
              Enlever le code
            </button>
          )}
        </li>
      </ul>
      {!compte.email && <p className="doux">Pour changer de numéro, demandez à votre patron de modifier votre fiche.</p>}
      <Erreur texte={erreur} />
      <button className="bouton creux" disabled={enCours} onClick={() => void lancer(quitter)}>
        Se déconnecter de cet appareil
      </button>
      <Retour />
    </>
  );
}
