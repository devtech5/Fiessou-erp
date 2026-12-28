import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { jugerMotDePasse, normaliserTelephone, type Compte, type Securite } from "@fiessou/noyau";

import { api, type Canal } from "../api.ts";
import { empreintePossible, entrerParEmpreinte } from "../empreinte.ts";
import { abandonnerEntree, actualiserCompte, quitter, terminerEntree, useVue } from "../magasin.ts";
import { accueillirInvite, lireInvitation, oublierEnseigne, oublierInvitation, useEnseigneRetenue } from "../marque.ts";
import { Erreur, useAction } from "../outils.tsx";
import { Facade, Signature } from "./Enseigne.tsx";
import { Icone } from "../icones.tsx";
import { CONNEXION, INSCRIPTION } from "../public/adresses.ts";
import { Coche } from "../mouvement.tsx";
import { Jauge, Suite } from "./Protection.tsx";

/** La page publique mène droit à la bonne porte. */
const demandee = (): Porte | null =>
  location.pathname === INSCRIPTION ? "inscription" : location.pathname === CONNEXION ? "connexion" : null;

type Porte = "inscription" | "connexion" | "oubli" | "employe";

/** Comme Google : le compte se crée par e-mail, puis on y associe un numéro, puis on le protège. */
export function Acces({ compte, securite }: { compte: Compte | null; securite: Securite | null }) {
  const [voulue, definirPorte] = useState(demandee);
  const enseigne = useEnseigneRetenue();
  // Sur un appareil qui connaît déjà la maison, on se connecte : on ne crée pas de compte.
  const porte = voulue ?? (!enseigne ? "inscription" : enseigne.employe ? "employe" : "connexion");
  useEffect(() => void accueillirInvite().catch(() => undefined), []);
  const inscrire = () => {
    oublierEnseigne();
    definirPorte("inscription");
  };
  const { enCours, erreur, lancer } = useAction();
  return (
    <div className="connexion">
      <Facade enseigne={enseigne} />
      <main className="pile">
        {securite ? (
          <>
            <Suite securite={securite} />
            <button className="lien" disabled={enCours} onClick={() => void lancer(abandonnerEntree)}>
              {compte ? "Plus tard" : "Utiliser un autre compte"}
            </button>
          </>
        ) : compte ? (
          <>
            <Jauge niveau="rouge" />
            <Telephone />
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
                Entrer avec un code reçu sur mon numéro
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
            {!compte && !securite && porte !== "inscription" && (
              <button className="lien" onClick={inscrire}>
                Ce n’est pas mon entreprise
              </button>
            )}
            <Signature />
          </>
        )}
        {!enseigne && !compte && !securite && <RetourAuSite />}
      </main>
    </div>
  );
}

/** Le visiteur venu par la page publique peut y revenir. */
export const RetourAuSite = () => (
  <a className="lien" href="/pro">
    Découvrir Fiessou
  </a>
);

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

/** Une question par écran. Le compte n'existe qu'à la fin, avec un e-mail déjà vérifié. */
function Inscription() {
  const [d, definir] = useState<{ nom?: string; email?: string; envoye?: boolean; jeton?: string }>({});
  const { nom, email, jeton } = d;
  if (!nom)
    return (
      <Formulaire
        key="nom"
        titre="Comment vous appelez-vous ?"
        aide="Un seul compte Fiessou pour toutes vos activités et tous nos services."
        bouton="Continuer"
        action={async (champ) => definir({ ...d, nom: champ("nom") })}
      >
        <label className="champ">
          Votre nom complet
          <input name="nom" required pattern=".*\S.*" maxLength={120} autoComplete="name" />
        </label>
      </Formulaire>
    );
  if (!email)
    return (
      <Formulaire
        key="email"
        titre={`Bonjour ${nom}, quel est votre e-mail ?`}
        aide="Nous y envoyons un code à 6 chiffres."
        bouton="Recevoir mon code"
        action={async (champ) => {
          await api.codeInscription(champ("email"));
          definir({ ...d, email: champ("email") });
        }}
      >
        <ChampEmail />
      </Formulaire>
    );
  if (!jeton)
    return (
      <>
        <Formulaire
          key="code"
          titre="Vérifiez votre e-mail"
          aide={`Tapez le code envoyé à ${email}. Il est valable 10 minutes.`}
          bouton="Vérifier"
          action={async (champ) => definir({ ...d, jeton: await api.verifierInscription(email, champ("code")) })}
        >
          <ChampCode />
        </Formulaire>
        <Renvoi envoyer={() => api.codeInscription(email)} />
        <button className="lien" onClick={() => definir({ nom })}>
          Changer d’adresse
        </button>
      </>
    );
  return (
    <Formulaire
      key="mot"
      titre="Choisissez un mot de passe"
      aide="8 caractères au moins, sans votre nom ni votre e-mail."
      bouton="Créer mon compte"
      action={async (champ) => {
        const raison = jugerMotDePasse(champ("motdepasse"), { nom, email });
        if (raison) throw new Error(raison);
        await api.inscrire(jeton, nom, email, champ("motdepasse"));
        await terminerEntree();
      }}
    >
      {/* Le gestionnaire de mots de passe du téléphone retient ainsi la bonne adresse. */}
      <input className="cache" name="identifiant" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
      <ChampMotDePasse nouveau />
    </Formulaire>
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
  <>
    <label className="champ">
      Numéro de téléphone mobile
      <input name="telephone" type="tel" inputMode="tel" required autoComplete="tel" />
    </label>
    <fieldset>
      <legend>Recevoir le code par</legend>
      <label className="option">
        <input type="radio" name="canal" value="whatsapp" defaultChecked />
        WhatsApp
      </label>
      <label className="option">
        <input type="radio" name="canal" value="sms" />
        SMS
      </label>
    </fieldset>
  </>
);

/** Un employé n'a besoin ni d'e-mail ni de mot de passe : son patron a inscrit son numéro. */
export function Employe({ reussi }: { reussi?: () => void }) {
  const [numero, definirNumero] = useState<string | null>(null);
  const [canal, definirCanal] = useState<Canal>("whatsapp");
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
          await api.codeTelephone(lu, champ("canal") as Canal);
          definirCanal(champ("canal") as Canal);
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
          const jeton = lireInvitation();
          // Une invitation périmée n'empêche rien : le patron acceptera ce téléphone à la main.
          if (jeton) await api.securite.invitation(jeton).catch(() => undefined);
          oublierInvitation();
          if (await terminerEntree()) reussi?.();
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={() => api.codeTelephone(numero, canal)} />
    </>
  );
}

/** Associe le numéro à l'inscription, ou le remplace plus tard : le changement attend alors 48 heures. */
export function Telephone({ remplacer }: { remplacer?: (s: Securite) => void }) {
  const [numero, definirNumero] = useState<string | null>(null);
  const [canal, definirCanal] = useState<Canal>("whatsapp");
  const envoyer = (n: string, par: Canal) => (remplacer ? api.securite.codeNumero(n, par) : api.codeTelephone(n, par));
  if (!numero) {
    return (
      <Formulaire
        titre={remplacer ? "Changer de numéro" : "Votre numéro de téléphone"}
        aide={
          remplacer
            ? "Par sécurité, le nouveau numéro sert après 48 heures. Vous pouvez annuler jusque-là."
            : "Il est obligatoire, et un numéro ne sert qu’à un seul compte."
        }
        bouton="Recevoir mon code"
        action={async (champ) => {
          const [lu, par] = [lireNumero(champ("telephone")), champ("canal") as Canal];
          await envoyer(lu, par);
          definirCanal(par);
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
        aide={`Envoyé au ${numero} par ${canal === "sms" ? "SMS" : "WhatsApp"}.`}
        bouton="Vérifier"
        action={async (champ) => {
          if (remplacer) return remplacer(await api.securite.changerNumero(numero, champ("code")));
          await api.verifierTelephone(numero, champ("code"));
          await actualiserCompte();
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={() => envoyer(numero, canal)} />
      <button className="lien" onClick={() => definirNumero(null)}>
        Corriger le numéro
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
          await api.codeOubli(champ("email"));
          definirEmail(champ("email"));
        }}
      >
        <ChampEmail />
      </Formulaire>
    );
  }
  return (
    <>
      <Formulaire
        key={email}
        titre="Entrez le code reçu"
        aide={`Si un compte existe pour ${email}, un code vient d’y être envoyé.`}
        bouton="Continuer"
        action={async (champ) => {
          await api.verifierOubli(email, champ("code"));
          await terminerEntree();
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={() => api.codeOubli(email)} />
    </>
  );
}

/** Se reconnecter : par empreinte, par mot de passe, ou par numéro pour un employé. */
export function Connexion({ reussi }: { reussi?: () => void }) {
  const parNumero = useVue().compte?.email === null;
  const chezSoi = useEnseigneRetenue() !== null;
  const [reconnu, definirReconnu] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  if (parNumero) return <Employe reussi={reussi} />;
  const finir = async () => {
    if (await terminerEntree()) reussi?.();
  };
  const entrer = () =>
    void lancer(async () => {
      await entrerParEmpreinte();
      definirReconnu(true);
      // Le temps de voir la coche.
      await new Promise((r) => setTimeout(r, 450));
      await finir();
    });
  return (
    <>
      {empreintePossible() && chezSoi && (
        <button className={`doigt ${enCours ? "attend" : ""} ${reconnu ? "reconnu" : ""}`} disabled={enCours} onClick={entrer}>
          <span>{reconnu ? <Coche /> : <Icone nom="empreinte" />}</span>
          Entrer avec mon empreinte ou mon visage
        </button>
      )}
      {chezSoi && <Erreur texte={erreur} />}
      <Formulaire
        titre="Se connecter"
        bouton="Entrer"
        action={async (champ) => {
          await api.connecter(champ("identifiant"), champ("motdepasse"));
          await finir();
        }}
      >
        <label className="champ">
          E-mail ou numéro de téléphone
          <input name="identifiant" required autoComplete="username webauthn" autoCapitalize="none" spellCheck={false} />
        </label>
        <ChampMotDePasse />
      </Formulaire>
      {empreintePossible() && !chezSoi && (
        <button className="bouton creux large" disabled={enCours} onClick={entrer}>
          Entrer avec mon empreinte ou mon visage
        </button>
      )}
      {!chezSoi && <Erreur texte={erreur} />}
    </>
  );
}
