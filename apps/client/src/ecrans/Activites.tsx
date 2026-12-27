import { useRef, useState } from "react";

import { METIERS, nouvelId, TAILLES, type Compte, type Metier, type Taille } from "@fiessou/noyau";

import { api } from "../api.ts";
import { Logo } from "../App.tsx";
import { ouvrirActivite, recevoirCompte } from "../magasin.ts";
import { Erreur, useAction } from "../outils.tsx";

/** Un compte, plusieurs activités : chacune a son stock, sa caisse et ses appareils. */
export function Activites({ compte }: { compte: Compte }) {
  const [ajout, definirAjout] = useState(false);
  const aucune = compte.entreprises.length === 0;
  const entrer = async (id: string) => {
    await ouvrirActivite(id);
    location.hash = "";
  };
  return (
    <>
      <header className="entete">
        <div>
          <Logo />
          <strong>{compte.nom}</strong>
        </div>
      </header>
      <main className="pile">
        {ajout || aucune ? (
          <Ajout premiere={aucune} fermer={() => definirAjout(false)} entrer={entrer} />
        ) : (
          <>
            <h1>Mes activités</h1>
            <ul className="liste">
              {compte.entreprises.map((e) => (
                <li key={e.id}>
                  <div className="pousse">
                    {e.nom}
                    <p className="doux">{METIERS[e.metier]}</p>
                  </div>
                  <button className="bouton" aria-label={`Entrer dans ${e.nom}`} onClick={() => void entrer(e.id)}>
                    Entrer
                  </button>
                </li>
              ))}
            </ul>
            <button className="bouton creux large" onClick={() => definirAjout(true)}>
              Ajouter une activité
            </button>
            <a className="bouton creux large" href="#personnel">
              Mon personnel
            </a>
          </>
        )}
      </main>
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
        <button type="button" className="lien" onClick={fermer}>
          Retour
        </button>
      )}
    </form>
  );
}

const Choix = ({ titre, nom, options }: { titre: string; nom: string; options: [string, string][] }) => (
  <fieldset>
    <legend>
      <h2>{titre}</h2>
    </legend>
    {options.map(([valeur, texte], i) => (
      <label key={valeur} className="option">
        <input type="radio" name={nom} value={valeur} defaultChecked={i === 0} />
        {texte}
      </label>
    ))}
  </fieldset>
);
