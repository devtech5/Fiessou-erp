import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { normaliserTelephone, type Compte } from "@fiessou/noyau";

import { api } from "../api.ts";
import { actualiserCompte, quitter, useVue } from "../magasin.ts";
import { accueillirInvite, oublierEnseigne, useEnseigneRetenue } from "../marque.ts";
import { Erreur, useAction } from "../outils.tsx";
import { Facade, Signature } from "./Enseigne.tsx";

type Porte = "inscription" | "connexion" | "oubli" | "employe";

/** Comme Google : le compte se crée par e-mail, puis on y associe un numéro. Les deux sont vérifiés. */
export function Acces({ compte }: { compte: Compte | null }) {
  const [voulue, definirPorte] = useState<Porte | null>(null);
  const enseigne = useEnseigneRetenue();
  // Sur un appareil qui connaît déjà la maison, on se connecte : on ne crée pas de compte.
  const porte = voulue ?? (!enseigne ? "inscription" : enseigne.employe ? "employe" : "connexion");
  useEffect(() => void accueillirInvite().catch(() => undefined), []);
  const inscrire = () => {
    oublierEnseigne();
    definirPorte("inscription");
  };
  const { enCours, erreur, lancer } = useAction();
  const etape = !compte ? 1 : !compte.emailVerifie ? 2 : 3;
  return (
    <>
      <Facade enseigne={enseigne} />
      <main className="pile">
        {(compte || porte === "inscription") && (
          <div className="pas" role="img" aria-label={`Étape ${etape} sur 3`}>
            {[1, 2, 3].map((i) => (
              <i key={i} className={i <= etape ? "fait" : ""} />
            ))}
          </div>
        )}
        {compte ? (
          <>
            {compte.emailVerifie ? <Telephone /> : <Email email={compte.email!} />}
            <Erreur texte={erreur} />
            <button className="lien" disabled={enCours} onClick={() => void lancer(quitter)}>
              Utiliser un autre compte
            </button>
          </>
        ) : porte === "inscription" ? (
          <>
            <Inscription />
            <button className="bouton creux large" onClick={() => definirPorte("connexion")}>
              J’ai déjà un compte
            </button>
            <button className="bouton creux large" onClick={() => definirPorte("employe")}>
              Mon patron m’a donné un accès
            </button>
          </>
        ) : porte === "connexion" ? (
          <>
            <Connexion />
            <button className="lien" onClick={() => definirPorte("oubli")}>
              Mot de passe oublié
            </button>
            {enseigne && (
              <button className="bouton creux large" onClick={() => definirPorte("employe")}>
                Entrer avec mon numéro
              </button>
            )}
            <button className="lien" onClick={inscrire}>
              Créer un compte Fiessou
            </button>
          </>
        ) : porte === "employe" ? (
          <>
            <Employe />
            {enseigne ? (
              <button className="bouton creux large" onClick={() => definirPorte("connexion")}>
                Entrer avec un mot de passe
              </button>
            ) : (
              <button className="lien" onClick={() => definirPorte("inscription")}>
                Retour
              </button>
            )}
          </>
        ) : (
          <>
            <Oubli />
            <button className="lien" onClick={() => definirPorte("connexion")}>
              Retour
            </button>
          </>
        )}
        {enseigne && (
          <>
            {!compte && porte !== "inscription" && (
              <button className="lien" onClick={inscrire}>
                Ce n’est pas mon entreprise
              </button>
            )}
            <Signature />
          </>
        )}
      </main>
    </>
  );
}

export function Formulaire({
  titre,
  aide,
  bouton,
  action,
  children,
}: {
  titre: string;
  aide?: string;
  bouton: string;
  action: (champ: (nom: string) => string) => Promise<unknown>;
  children: ReactNode;
}) {
  const { enCours, erreur, lancer } = useAction();
  const envoyer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    // Le mot de passe part tel quel ; seuls les autres champs perdent leurs espaces en trop.
    void lancer(() => action((nom) => (nom === "motdepasse" ? String(f.get(nom)) : String(f.get(nom) ?? "").trim())));
  };
  return (
    <form className="pile" onSubmit={envoyer}>
      <div className="serre">
        <h1>{titre}</h1>
        {aide && <p className="doux">{aide}</p>}
      </div>
      {children}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {enCours ? "Un instant…" : bouton}
      </button>
    </form>
  );
}

export const ChampEmail = () => (
  <label className="champ">
    Adresse e-mail
    <input name="email" type="email" required autoComplete="email" />
  </label>
);
export const ChampMotDePasse = ({ nouveau = false }: { nouveau?: boolean }) => (
  <label className="champ">
    {nouveau ? "Mot de passe, 8 caractères au moins" : "Mot de passe"}
    <input
      name="motdepasse"
      type="password"
      required
      minLength={nouveau ? 8 : 1}
      autoComplete={nouveau ? "new-password" : "current-password"}
    />
  </label>
);
export const ChampCode = () => (
  <label className="champ">
    Code à 6 chiffres
    <input className="montant" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
  </label>
);

function Inscription() {
  return (
    <Formulaire
      titre="Créez votre compte Fiessou"
      aide="Un seul compte pour toutes vos activités et tous nos services."
      bouton="Continuer"
      action={async (champ) => {
        await api.inscrire(champ("nom"), champ("email"), champ("motdepasse"));
        await actualiserCompte();
      }}
    >
      <label className="champ">
        Votre nom
        <input name="nom" required maxLength={120} autoComplete="name" />
      </label>
      <ChampEmail />
      <ChampMotDePasse nouveau />
    </Formulaire>
  );
}

function Email({ email }: { email: string }) {
  return (
    <>
      <Formulaire
        titre="Vérifiez votre e-mail"
        aide={`Tapez le code envoyé à ${email}.`}
        bouton="Vérifier"
        action={async (champ) => {
          await api.verifierEmail(email, champ("code"));
          await actualiserCompte();
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={() => api.codeEmail(email)} />
    </>
  );
}

const lireNumero = (saisie: string) => {
  const lu = normaliserTelephone(saisie);
  if (!lu)
    throw new Error(
      "Donnez un numéro mobile à 10 chiffres, par exemple 07 07 12 34 56. Hors de Côte d’Ivoire, commencez par + et l’indicatif.",
    );
  return lu;
};
const ChampNumero = () => (
  <label className="champ">
    Numéro de téléphone mobile
    <input name="telephone" type="tel" inputMode="tel" required autoComplete="tel" />
  </label>
);

/** Un employé n'a besoin ni d'e-mail ni de mot de passe : son patron a inscrit son numéro. */
export function Employe({ reussi }: { reussi?: () => void }) {
  const [numero, definirNumero] = useState<string | null>(null);
  if (!numero) {
    return (
      <Formulaire
        titre="Entrer avec votre numéro"
        aide="Donnez le numéro que votre patron a inscrit dans son personnel."
        bouton="Recevoir mon code"
        action={async (champ) => {
          const lu = lireNumero(champ("telephone"));
          // Une ancienne session d'une autre personne sur ce téléphone gênerait l'entrée.
          await api.deconnecter().catch(() => undefined);
          await api.codeTelephone(lu);
          definirNumero(lu);
        }}
      >
        <ChampNumero />
      </Formulaire>
    );
  }
  return (
    <>
      <Formulaire
        key={numero}
        titre="Entrez le code reçu"
        aide={`Envoyé au ${numero}.`}
        bouton="Entrer"
        action={async (champ) => {
          await api.entrerParTelephone(numero, champ("code"));
          await actualiserCompte();
          reussi?.();
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={() => api.codeTelephone(numero)} />
    </>
  );
}

/** À l'inscription, ou plus tard avec le mot de passe pour remplacer un numéro. */
export function Telephone({ remplacer = false, fini }: { remplacer?: boolean; fini?: () => void }) {
  const [numero, definirNumero] = useState<string | null>(null);
  const [motDePasse, definirMotDePasse] = useState<string | undefined>();
  if (!numero) {
    return (
      <Formulaire
        titre={remplacer ? "Changer de numéro" : "Associez votre numéro"}
        aide={
          remplacer
            ? "Le code arrivera sur le nouveau numéro. Vous recevrez aussi un e-mail de confirmation."
            : "Il est obligatoire. Il protège votre compte et aide à le retrouver."
        }
        bouton="Recevoir mon code"
        action={async (champ) => {
          const lu = lireNumero(champ("telephone"));
          const secret = remplacer ? champ("motdepasse") : undefined;
          await api.codeTelephone(lu, secret);
          definirMotDePasse(secret);
          definirNumero(lu);
        }}
      >
        <ChampNumero />
        {remplacer && <ChampMotDePasse />}
      </Formulaire>
    );
  }
  return (
    <>
      <Formulaire
        key={numero}
        titre="Entrez le code reçu"
        aide={`Envoyé au ${numero}.`}
        bouton="Vérifier"
        action={async (champ) => {
          await api.verifierTelephone(numero, champ("code"), motDePasse);
          await actualiserCompte();
          fini?.();
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={() => api.codeTelephone(numero, motDePasse)} />
      <button className="lien" onClick={() => definirNumero(null)}>
        Changer de numéro
      </button>
    </>
  );
}

const ATTENTE = 60;
export function Renvoi({ envoyer }: { envoyer: () => Promise<unknown> }) {
  const [reste, definirReste] = useState(ATTENTE);
  const { enCours, erreur, lancer } = useAction();
  useEffect(() => {
    if (reste === 0) return;
    const minuterie = setTimeout(() => definirReste(reste - 1), 1000);
    return () => clearTimeout(minuterie);
  }, [reste]);
  return (
    <>
      <Erreur texte={erreur} />
      <button
        className="lien"
        disabled={reste > 0 || enCours}
        onClick={() =>
          void lancer(async () => {
            await envoyer();
            definirReste(ATTENTE);
          })
        }
      >
        {reste > 0 ? `Renvoyer un code dans ${reste} s` : "Renvoyer un code"}
      </button>
    </>
  );
}

function Oubli() {
  const [email, definirEmail] = useState<string | null>(null);
  if (!email) {
    return (
      <Formulaire
        titre="Mot de passe oublié"
        aide="Nous envoyons un code à votre adresse e-mail."
        bouton="Recevoir mon code"
        action={async (champ) => {
          await api.codeMotDePasse(champ("email"));
          definirEmail(champ("email"));
        }}
      >
        <ChampEmail />
      </Formulaire>
    );
  }
  return (
    <Formulaire
      key={email}
      titre="Choisissez un nouveau mot de passe"
      aide={`Si un compte existe pour ${email}, un code vient d’y être envoyé.`}
      bouton="Changer et entrer"
      action={async (champ) => {
        await api.changerMotDePasse(email, champ("code"), champ("motdepasse"));
        await api.connecter(email, champ("motdepasse"));
        await actualiserCompte();
      }}
    >
      <ChampCode />
      <ChampMotDePasse nouveau />
    </Formulaire>
  );
}

/** Se reconnecter : par e-mail, ou par numéro pour un employé. */
export function Connexion({ reussi }: { reussi?: () => void }) {
  const parNumero = useVue().compte?.email === null;
  if (parNumero) return <Employe reussi={reussi} />;
  return (
    <Formulaire
      titre="Se connecter"
      bouton="Entrer"
      action={async (champ) => {
        await api.connecter(champ("email"), champ("motdepasse"));
        await actualiserCompte();
        reussi?.();
      }}
    >
      <ChampEmail />
      <ChampMotDePasse />
    </Formulaire>
  );
}
