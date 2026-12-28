import { useRef, useState } from "react";

import { ACCES, compteVerifie, METIERS, nouvelId, TAILLES, type LicenceActivite, type Metier, type Taille } from "@fiessou/noyau";

import { api } from "../api.ts";
import { oublierOrpheline, ouvrirActivite, recevoirCompte, type Orpheline, type Vue } from "../magasin.ts";
import { date, Erreur, useAction } from "../outils.tsx";
import { ChampCode, ChampEmail, ChampMotDePasse, Formulaire, Renvoi } from "./Acces.tsx";

/** Un compte, plusieurs activités : les siennes, et celles où un patron a donné un accès. */
export function Activites({ vue }: { vue: Vue }) {
  const compte = vue.compte!;
  const [ajout, definirAjout] = useState(false);
  const aucune = compte.entreprises.length === 0;
  const employe = !compteVerifie(compte);
  const entrer = async (id: string) => {
    await ouvrirActivite(id);
    location.hash = "";
  };
  if (ajout && employe) return <AjoutEmail fermer={() => definirAjout(false)} />;
  const administration = compte.admin && <a href="#administration">Administration de Fiessou</a>;
  if (ajout || (aucune && !employe))
    return (
      <>
        <Ajout premiere={aucune} fermer={() => definirAjout(false)} entrer={entrer} />
        {administration}
      </>
    );
  return (
    <>
      <h1>{aucune ? `Bonjour ${compte.nom}` : "Mes activités"}</h1>
      {vue.orphelines.map((o) => (
        <AccesFerme key={o.id} orpheline={o} />
      ))}
      {aucune && <p>Aucune activité ne vous est ouverte en ce moment. Demandez à votre patron de vérifier votre accès.</p>}
      {!aucune && (
        <ul className="liste">
          {compte.entreprises.map((e) => (
            <li key={e.id}>
              <div className="pousse">
                {e.nom}
                <p className="doux">
                  {METIERS[e.metier]}
                  {e.role !== "proprietaire" && `. Vous y êtes ${ACCES[e.role].nom.toLowerCase()}`}
                  {e.role === "proprietaire" && e.licence && <span className="bloc">{etatLicence(e.licence)}</span>}
                </p>
              </div>
              <button className="bouton" aria-label={`Entrer dans ${e.nom}`} onClick={() => void entrer(e.id)}>
                Entrer
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="bouton creux large" onClick={() => definirAjout(true)}>
        {employe ? "Ouvrir ma propre activité" : "Ajouter une activité"}
      </button>
      {administration}
    </>
  );
}

const etatLicence = ({ jusqua, fin }: LicenceActivite) =>
  jusqua === null ? "Pas encore de licence" : fin && fin > Date.now() ? `Licence jusqu’au ${date(fin)}` : "Licence terminée";

function AccesFerme({ orpheline }: { orpheline: Orpheline }) {
  const [sur, definirSur] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  return (
    <div className="message">
      <p>
        Votre accès à {orpheline.nom} a été retiré, mais des ventes notées sur cet appareil ne sont pas encore parties. Demandez au patron
        de rouvrir l’accès : elles partiront toutes seules.
      </p>
      <Erreur texte={erreur} />
      {sur ? (
        <button className="bouton creux" disabled={enCours} onClick={() => void lancer(() => oublierOrpheline(orpheline.id))}>
          Oui, effacer ces ventes pour toujours
        </button>
      ) : (
        <button className="lien" onClick={() => definirSur(true)}>
          Effacer ces ventes
        </button>
      )}
    </div>
  );
}

/** Pour posséder une activité, il faut un compte complet : e-mail vérifié et mot de passe. */
function AjoutEmail({ fermer }: { fermer: () => void }) {
  const [email, definirEmail] = useState<string | null>(null);
  return (
    <>
      {email ? (
        <>
          <Formulaire
            key={email}
            titre="Vérifiez votre e-mail"
            aide={`Tapez le code envoyé à ${email}, et choisissez un mot de passe. Ensuite, vous entrerez avec eux.`}
            bouton="Continuer"
            action={async (champ) => recevoirCompte(await api.ajouterEmail(email, champ("code"), champ("motdepasse")))}
          >
            <ChampCode />
            <ChampMotDePasse nouveau />
          </Formulaire>
          <Renvoi envoyer={() => api.codeNouvelEmail(email)} />
        </>
      ) : (
        <Formulaire
          titre="Ajoutez votre e-mail"
          aide="Il protège les activités qui vous appartiennent. Votre accès actuel ne change pas."
          bouton="Recevoir mon code"
          action={async (champ) => {
            await api.codeNouvelEmail(champ("email"));
            definirEmail(champ("email"));
          }}
        >
          <ChampEmail />
        </Formulaire>
      )}
      <button className="retour" onClick={fermer}>
        Retour
      </button>
    </>
  );
}

function Ajout({ premiere, fermer, entrer }: { premiere: boolean; fermer: () => void; entrer: (id: string) => Promise<void> }) {
  // Le même identifiant sert si l'on réessaie après une coupure : jamais deux activités.
  const id = useRef(nouvelId());
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const donnees = { nom: String(f.get("nom")), metier: f.get("metier") as Metier, taille: f.get("taille") as Taille };
          await recevoirCompte(await api.creerActivite(id.current, donnees));
          await entrer(id.current);
        });
      }}
    >
      <div className="serre">
        <h1>{premiere ? "Votre compte est prêt" : "Ajouter une activité"}</h1>
        <p className="doux">
          {premiere
            ? "Ajoutez votre première activité. Vous pourrez en avoir plusieurs."
            : "Elle s’ajoute à votre compte, sans nouvelle inscription."}
        </p>
      </div>
      <label className="champ">
        Nom de l’activité
        <input name="nom" required pattern=".*\S.*" maxLength={120} autoComplete="organization" />
      </label>
      <Choix titre="Que fait-elle ?" nom="metier" options={Object.entries(METIERS)} />
      <Choix titre="Combien êtes-vous ?" nom="taille" options={Object.entries(TAILLES).map(([k, t]) => [k, t.question])} />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {enCours ? "Création…" : "Ajouter"}
      </button>
      {!premiere && (
        <button type="button" className="retour" onClick={fermer}>
          Retour
        </button>
      )}
    </form>
  );
}

export const Choix = ({ titre, nom, options, choisi }: { titre: string; nom: string; options: [string, string][]; choisi?: string }) => (
  <fieldset>
    <legend>
      <h2>{titre}</h2>
    </legend>
    {options.map(([valeur, texte], i) => (
      <label key={valeur} className="option">
        <input type="radio" name={nom} value={valeur} defaultChecked={choisi ? valeur === choisi : i === 0} />
        {texte}
      </label>
    ))}
  </fieldset>
);
