import { useState, type FormEvent } from "react";

import { METIERS, TAILLES, type Metier, type Profil, type Taille } from "@fiessou/noyau";

import { api } from "../api.ts";
import { Logo } from "../App.tsx";
import { entrer } from "../magasin.ts";
import { Erreur, useAction } from "../outils.tsx";

export function Acces({ profil }: { profil: Profil | null }) {
  const [mode, definirMode] = useState<"inscription" | "connexion">("inscription");
  return (
    <>
      <header className="entete">
        <div>
          <Logo />
          <strong>Fiessou</strong>
        </div>
      </header>
      <main className="pile">
        {mode === "inscription" || profil ? <Inscription profil={profil} /> : <Connexion />}
        {!profil && (
          <button className="lien" onClick={() => definirMode(mode === "inscription" ? "connexion" : "inscription")}>
            {mode === "inscription" ? "J’ai déjà un compte" : "Créer un compte"}
          </button>
        )}
      </main>
    </>
  );
}

/** Si le compte existe sans commerce (connexion coupée au milieu), on reprend ici. */
function Inscription({ profil }: { profil: Profil | null }) {
  const [metier, definirMetier] = useState<Metier | null>(null);
  const [taille, definirTaille] = useState<Taille | null>(null);
  const [compteCree, definirCompteCree] = useState(profil !== null);
  const { enCours, erreur, lancer } = useAction();
  const etape = metier === null ? 1 : taille === null ? 2 : 3;

  const envoyer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void lancer(async () => {
      if (!compteCree) {
        await api.inscrire(String(f.get("nom")), String(f.get("email")), String(f.get("motdepasse")));
        definirCompteCree(true);
      }
      await entrer(await api.creerEntreprise({ nom: String(f.get("commerce")), metier: metier!, taille: taille! }));
    });
  };

  return (
    <>
      <div className="pas" role="img" aria-label={`Étape ${etape} sur 3`}>
        {[1, 2, 3].map((i) => (
          <i key={i} className={i <= etape ? "fait" : ""} />
        ))}
      </div>
      {metier === null ? (
        <>
          <h1>Que faites-vous ?</h1>
          <div className="choix">
            {(Object.keys(METIERS) as Metier[]).map((m) => (
              <button key={m} onClick={() => definirMetier(m)}>
                {METIERS[m]}
              </button>
            ))}
          </div>
        </>
      ) : taille === null ? (
        <>
          <h1>Combien êtes-vous ?</h1>
          <div className="choix un">
            {(Object.keys(TAILLES) as Taille[]).map((t) => (
              <button key={t} onClick={() => definirTaille(t)}>
                {TAILLES[t].question}
                <span className="doux">{TAILLES[t].detail}</span>
              </button>
            ))}
          </div>
          <button className="lien" onClick={() => definirMetier(null)}>
            Retour
          </button>
        </>
      ) : (
        <form className="pile" onSubmit={envoyer}>
          <h1>Votre commerce</h1>
          <label className="champ">
            Nom du commerce
            <input name="commerce" required maxLength={120} autoComplete="organization" />
          </label>
          {!compteCree && (
            <>
              <label className="champ">
                Votre nom
                <input name="nom" required maxLength={120} autoComplete="name" />
              </label>
              <Identifiants nouveau />
            </>
          )}
          <Erreur texte={erreur} />
          <button className="bouton large" disabled={enCours}>
            {enCours ? "Création…" : "Ouvrir mon commerce"}
          </button>
          <button type="button" className="lien" onClick={() => definirTaille(null)}>
            Retour
          </button>
        </form>
      )}
    </>
  );
}

const Identifiants = ({ nouveau = false }: { nouveau?: boolean }) => (
  <>
    <label className="champ">
      Adresse e-mail
      <input name="email" type="email" required autoComplete="email" />
    </label>
    <label className="champ">
      Mot de passe{nouveau && ", 8 caractères au moins"}
      <input name="motdepasse" type="password" required minLength={nouveau ? 8 : 1} autoComplete={nouveau ? "new-password" : "current-password"} />
    </label>
  </>
);

export function Connexion() {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          await api.connecter(String(f.get("email")), String(f.get("motdepasse")));
          await entrer(await api.moi());
        });
      }}
    >
      <h1>Se connecter</h1>
      <Identifiants />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {enCours ? "Connexion…" : "Entrer"}
      </button>
    </form>
  );
}
