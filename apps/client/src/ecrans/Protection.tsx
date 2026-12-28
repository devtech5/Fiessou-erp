import { useEffect, useState } from "react";
import { renderSVG } from "uqr";

import { ecrireCodeSecours, EVENEMENTS, jugerMotDePasse, NIVEAUX, RANG_A_RETAPER, type Niveau, type Securite } from "@fiessou/noyau";

import { api, Refus } from "../api.ts";
import { ajouterEmpreinte, empreintePossible, prouverParEmpreinte } from "../empreinte.ts";
import { actualiserCompte, continuerEntree, nomAppareil } from "../magasin.ts";
import { date, Erreur, heure, useAction } from "../outils.tsx";
import { ChampCode, ChampMotDePasse, Formulaire, Renvoi, Telephone } from "./Acces.tsx";

export function Jauge({ niveau }: { niveau: Niveau }) {
  const { nom, part } = NIVEAUX[niveau];
  return (
    <div className={`jauge ${niveau}`} role="img" aria-label={`${nom}, ${part} %`}>
      <p>
        <strong>{part} %</strong> {nom}
      </p>
      <span>
        <i style={{ width: `${part}%` }} />
      </span>
    </div>
  );
}

/** Rappel permanent tant que le compte n'est pas vert. */
export const Rappel = () => (
  <a className="rappel" href="#securite">
    <Jauge niveau="orange" />
    Veuillez sécuriser votre compte pour pouvoir effectuer un abonnement.
  </a>
);

/** Ce qui reste à faire entre la connexion et l'ouverture du compte. */
export function Suite({ securite: s }: { securite: Securite }) {
  if (s.blocage === "second-facteur") return <Preuve securite={s} fini={() => continuerEntree()} connexion />;
  if (s.blocage === "mot-de-passe") return <NouveauMotDePasse securite={s} fini={() => continuerEntree()} />;
  if (s.blocage === "a-proteger")
    return (
      <>
        <p className="message">Votre poste touche à l’argent ou au personnel. Protégez votre compte pour commencer.</p>
        <Proteger securite={s} fini={() => continuerEntree()} />
      </>
    );
  if (s.blocage === "appareil") return <AccordDuPatron />;
  return <AppareilAMoi />;
}

function AccordDuPatron() {
  const { enCours, erreur, lancer } = useAction();
  useEffect(() => {
    const minuterie = setInterval(() => void continuerEntree().catch(() => undefined), 20_000);
    return () => clearInterval(minuterie);
  }, []);
  return (
    <>
      <div className="serre">
        <h1>En attente de votre patron</h1>
        <p>Ce téléphone est nouveau. Votre patron doit l’accepter dans Fiessou, à la page Personnel.</p>
        <p className="doux">Cette page s’ouvre toute seule dès qu’il a accepté.</p>
      </div>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours} onClick={() => void lancer(() => continuerEntree())}>
        Vérifier maintenant
      </button>
    </>
  );
}

function AppareilAMoi() {
  const { enCours, erreur, lancer } = useAction();
  const repondre = (aMoi: boolean) =>
    lancer(async () => {
      await api.securite.declarer(aMoi);
      await continuerEntree({ appareilDeclare: true });
    });
  return (
    <>
      <div className="serre">
        <h1>Est-ce votre appareil ?</h1>
        <p className="doux">Sur votre appareil, l’empreinte ou le mot de passe suffira la prochaine fois.</p>
      </div>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours} onClick={() => void repondre(true)}>
        Oui, c’est le mien
      </button>
      <button className="bouton creux large" disabled={enCours} onClick={() => void repondre(false)}>
        Non, on me l’a prêté
      </button>
      <p className="doux">Sur un appareil prêté, Fiessou se ferme tout seul après 12 heures.</p>
    </>
  );
}

type Moyen = "empreinte" | "application" | "secours" | "mot" | "perte";

/** Prouver que c'est bien soi : à la connexion, ou avant un changement important. */
function Preuve({ securite: s, fini, connexion = false }: { securite: Securite; fini: (s: Securite) => unknown; connexion?: boolean }) {
  const protege = s.niveau === "vert";
  const possibles: [Moyen, string][] = [];
  if (protege && s.aUneCle && empreintePossible()) possibles.push(["empreinte", "Mon empreinte ou mon visage"]);
  if (protege && s.application) possibles.push(["application", "Mon application de codes"]);
  if (protege && s.codesRestants > 0) possibles.push(["secours", "Un code de secours"]);
  if (!protege && s.aMotDePasse) possibles.push(["mot", "Mon mot de passe"]);
  const [moyen, definirMoyen] = useState<Moyen>(possibles[0]?.[0] ?? "perte");
  const { enCours, erreur, lancer } = useAction();
  const titre = connexion ? "Deuxième vérification" : "Confirmez que c’est bien vous";

  if (possibles.length === 0 && !connexion)
    return <p className="message">Déconnectez-vous, puis entrez de nouveau avec votre numéro pour faire ce changement.</p>;
  return (
    <>
      {moyen === "empreinte" && (
        <>
          <div className="serre">
            <h1>{titre}</h1>
            <p className="doux">Posez votre doigt, ou regardez votre téléphone.</p>
          </div>
          <Erreur texte={erreur} />
          <button className="bouton large" disabled={enCours} onClick={() => void lancer(async () => fini(await prouverParEmpreinte()))}>
            {enCours ? "Un instant…" : "Utiliser mon empreinte ou mon visage"}
          </button>
        </>
      )}
      {moyen === "application" && (
        <Formulaire
          key="application"
          titre={titre}
          aide="Ouvrez votre application de codes et tapez le code de Fiessou."
          bouton="Vérifier"
          action={async (champ) => fini(await api.securite.prouver({ application: champ("code") }))}
        >
          <ChampCode />
        </Formulaire>
      )}
      {moyen === "secours" && (
        <Formulaire
          key="secours"
          titre="Tapez un code de secours"
          aide="Un des 8 codes que vous avez gardés. Chacun ne sert qu’une fois."
          bouton="Vérifier"
          action={async (champ) => fini(await api.securite.prouver({ secours: champ("secours") }))}
        >
          <ChampSecours />
        </Formulaire>
      )}
      {moyen === "mot" && (
        <Formulaire
          key="mot"
          titre={titre}
          bouton="Continuer"
          action={async (champ) => fini(await api.securite.prouver({ motDePasse: champ("motdepasse") }))}
        >
          <ChampMotDePasse />
        </Formulaire>
      )}
      {moyen === "perte" && <Perte securite={s} />}
      {possibles
        .filter(([m]) => m !== moyen)
        .map(([m, nom]) => (
          <button key={m} className="lien" onClick={() => definirMoyen(m)}>
            Utiliser plutôt : {nom.toLowerCase()}
          </button>
        ))}
      {connexion && moyen !== "perte" && s.blocage === "second-facteur" && (
        <button className="lien" onClick={() => definirMoyen("perte")}>
          Je n’ai plus rien de tout cela
        </button>
      )}
    </>
  );
}

/** Demande une preuve seulement quand le serveur en veut une, puis reprend l'action. */
export function usePreuve() {
  const [attente, definir] = useState<{ securite: Securite; action: () => Promise<unknown> } | null>(null);
  const tenter = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (e) {
      if (!(e instanceof Refus && e.code === "PREUVE")) throw e;
      definir({ securite: await api.securite.lire(), action });
    }
  };
  const preuve = attente && (
    <>
      <Preuve
        securite={attente.securite}
        fini={async () => {
          await attente.action();
          definir(null);
        }}
      />
      <button className="retour" onClick={() => definir(null)}>
        Annuler
      </button>
    </>
  );
  return { tenter, preuve };
}

const ChampSecours = ({ titre = "Code à 8 chiffres" }: { titre?: string }) => (
  <label className="champ">
    {titre}
    <input className="montant" name="secours" inputMode="numeric" autoComplete="off" pattern="[0-9]{4} ?[0-9]{4}" maxLength={9} required />
  </label>
);

/** Téléphone et codes perdus : 48 heures laissent au vrai propriétaire le temps d'annuler. */
function Perte({ securite }: { securite: Securite }) {
  const [s, definir] = useState(securite);
  const [envoye, definirEnvoye] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const demande = s.demandes.find((d) => d.type === "perte");
  const mure = demande && demande.disponibleLe <= Date.now();
  if (demande && !mure)
    return (
      <div className="serre">
        <h1>Votre demande est enregistrée</h1>
        <p>
          Revenez après le {date(demande.disponibleLe)} à {heure(demande.disponibleLe)}, avec votre mot de passe.
        </p>
        <p className="doux">Nous prévenons tous vos appareils. Si ce n’est pas vous, la demande peut être annulée depuis l’un d’eux.</p>
      </div>
    );
  const envoyer = () => api.securite.codePerte();
  if (!envoye)
    return (
      <>
        <div className="serre">
          <h1>{mure ? "Retrouver votre compte" : "Téléphone et codes perdus"}</h1>
          <p className="doux">
            {mure
              ? "Le délai est passé. Un dernier code par e-mail, puis vous choisirez un nouveau double facteur."
              : "Un code par e-mail, puis 48 heures d’attente. Ce délai empêche un voleur de prendre votre compte."}
          </p>
        </div>
        <Erreur texte={erreur} />
        <button
          className="bouton large"
          disabled={enCours}
          onClick={() =>
            void lancer(async () => {
              await envoyer();
              definirEnvoye(true);
            })
          }
        >
          Recevoir mon code par e-mail
        </button>
      </>
    );
  return (
    <>
      <Formulaire
        titre="Entrez le code reçu par e-mail"
        bouton={mure ? "Retrouver mon compte" : "Demander l’accès"}
        action={async (champ) => {
          if (mure) {
            await api.securite.finirPerte(champ("code"));
            return continuerEntree();
          }
          definir(await api.securite.demanderPerte(champ("code")));
          definirEnvoye(false);
        }}
      >
        <ChampCode />
      </Formulaire>
      <Renvoi envoyer={envoyer} />
    </>
  );
}

function NouveauMotDePasse({ securite: s, fini }: { securite: Securite; fini: (s: Securite) => unknown }) {
  return (
    <Formulaire
      titre="Choisissez un nouveau mot de passe"
      aide="8 caractères au moins, sans votre nom ni votre e-mail."
      bouton="Changer le mot de passe"
      action={async (champ) => {
        const raison = jugerMotDePasse(champ("motdepasse"), { nom: s.nom, email: s.email ?? undefined });
        if (raison) throw new Error(raison);
        await fini(await api.securite.motDePasse(champ("motdepasse"), champ("fermer") === "oui"));
      }}
    >
      <ChampMotDePasse nouveau />
      <label className="option">
        <input type="checkbox" name="fermer" value="oui" defaultChecked />
        Déconnecter mes autres appareils
      </label>
    </Formulaire>
  );
}

/** L'installation du double facteur, puis les codes de secours. Le compte passe au vert à la fin. */
export function Proteger({ securite, fini, plusTard }: { securite?: Securite; fini: () => unknown; plusTard?: () => void }) {
  const [s, definir] = useState<Securite | null>(securite ?? null);
  const [etape, definirEtape] = useState<"choix" | "application" | "secours" | "fin">("choix");
  const [aProuver, definirAProuver] = useState<(() => Promise<unknown>) | null>(null);
  const { enCours, erreur, lancer } = useAction();
  useEffect(() => {
    if (!s) void lancer(async () => definir(await api.securite.lire()));
  }, []);
  if (!s) return <Erreur texte={erreur} />;
  /** Refait l'action après la preuve, si le serveur en demande une. */
  const avecPreuve = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (e) {
      if (!(e instanceof Refus && e.code === "PREUVE")) throw e;
      definirAProuver(() => action);
    }
  };
  if (aProuver)
    return (
      <Preuve
        securite={s}
        fini={async () => {
          await aProuver();
          definirAProuver(null);
        }}
      />
    );
  const installe = (nouveau: Securite) => {
    definir(nouveau);
    definirEtape("secours");
  };
  if (etape === "application") return <Application fini={installe} retour={() => definirEtape("choix")} />;
  if (etape === "secours") return <CodesSecours fini={() => definirEtape("fin")} />;
  if (etape === "fin")
    return (
      <>
        <Jauge niveau="vert" />
        <div className="serre">
          <h1>Votre compte est protégé</h1>
          <p>Vous pouvez maintenant prendre un abonnement. Personne n’entre chez vous avec le seul mot de passe.</p>
        </div>
        <button className="bouton large" disabled={enCours} onClick={() => void lancer(async () => fini())}>
          Continuer
        </button>
        <Erreur texte={erreur} />
      </>
    );
  const dejaUn = s.application || s.aUneCle;
  return (
    <>
      <Jauge niveau="orange" />
      <div className="serre">
        <h1>Protégez votre compte</h1>
        <p>Veuillez sécuriser votre compte pour pouvoir effectuer un abonnement.</p>
      </div>
      <Erreur texte={erreur} />
      {dejaUn ? (
        <button className="bouton large" onClick={() => definirEtape("secours")}>
          Garder mes codes de secours
        </button>
      ) : (
        <ul className="choix un">
          {empreintePossible() && (
            <li>
              <button
                className="plein-largeur"
                disabled={enCours}
                onClick={() => void lancer(() => avecPreuve(async () => installe(await ajouterEmpreinte(nomAppareil()))))}
              >
                Mon empreinte ou mon visage
                <span className="doux">Recommandé. Le plus simple et le plus sûr : un faux site ne peut rien en faire.</span>
              </button>
            </li>
          )}
          <li>
            <button
              className="plein-largeur"
              disabled={enCours}
              onClick={() => void lancer(() => avecPreuve(async () => definirEtape("application")))}
            >
              Une application de codes
              <span className="doux">Google Authenticator, Microsoft Authenticator ou Authy.</span>
            </button>
          </li>
        </ul>
      )}
      <p className="doux">Un code par SMS ne protège pas assez : un voleur peut faire refaire votre carte SIM.</p>
      {plusTard && (
        <button className="lien" onClick={plusTard}>
          Plus tard
        </button>
      )}
    </>
  );
}

function Application({ fini, retour }: { fini: (s: Securite) => void; retour: () => void }) {
  const [cle, definirCle] = useState<{ secret: string; lien: string } | null>(null);
  const { erreur, lancer } = useAction();
  const mobile = matchMedia("(pointer: coarse)").matches;
  useEffect(() => void lancer(async () => definirCle(await api.securite.application())), []);
  if (!cle)
    return (
      <>
        <Erreur texte={erreur} />
        <button className="retour" onClick={retour}>
          Retour
        </button>
      </>
    );
  return (
    <>
      <Formulaire
        titre="Reliez votre application"
        aide={
          mobile
            ? "Touchez le bouton : Fiessou s’ajoute dans votre application. Puis tapez le code qu’elle affiche."
            : "Lisez ce carré avec votre application de codes, puis tapez le code qu’elle affiche."
        }
        bouton="Vérifier"
        action={async (champ) => fini(await api.securite.confirmerApplication(champ("code")))}
      >
        {mobile ? (
          <a className="bouton creux large" href={cle.lien}>
            Ouvrir mon application
          </a>
        ) : (
          <div
            className="qr"
            role="img"
            aria-label="Code QR à lire avec votre application"
            dangerouslySetInnerHTML={{ __html: renderSVG(cle.lien, { border: 2 }) }}
          />
        )}
        <details>
          <summary>Taper la clé à la main</summary>
          <p className="cle-manuelle">{cle.secret.match(/.{1,4}/g)!.join(" ")}</p>
        </details>
        <ChampCode />
      </Formulaire>
      <button className="retour" onClick={retour}>
        Retour
      </button>
    </>
  );
}

function CodesSecours({ fini }: { fini: (s: Securite) => void }) {
  const [lot, definirLot] = useState<{ lot: string; codes: string[] } | null>(null);
  const [notes, definirNotes] = useState(false);
  const [copie, definirCopie] = useState(false);
  const { erreur, lancer } = useAction();
  useEffect(() => void lancer(async () => definirLot(await api.securite.secours())), []);
  if (!lot) return <Erreur texte={erreur} />;
  if (notes)
    return (
      <>
        <Formulaire
          titre={`Tapez le code n° ${RANG_A_RETAPER}`}
          aide="Pour être sûr que vous les avez bien gardés."
          bouton="Terminer"
          action={async (champ) => fini(await api.securite.confirmerSecours(lot.lot, champ("secours")))}
        >
          <ChampSecours titre={`Code de secours n° ${RANG_A_RETAPER}`} />
        </Formulaire>
        <button className="lien" onClick={() => definirNotes(false)}>
          Revoir mes codes
        </button>
      </>
    );
  return (
    <>
      <div className="serre">
        <h1>Gardez vos 8 codes de secours</h1>
        <p>Si vous perdez votre téléphone, un seul de ces codes vous fait entrer. Écrivez-les sur papier et rangez-les.</p>
      </div>
      <ol className="secours">
        {lot.codes.map((c) => (
          <li key={c}>{ecrireCodeSecours(c)}</li>
        ))}
      </ol>
      <p className="message">Ils ne seront plus jamais montrés. Chaque code ne sert qu’une fois.</p>
      <button className="bouton large" onClick={() => definirNotes(true)}>
        Je les ai écrits
      </button>
      <button
        className="lien"
        onClick={() =>
          void lancer(async () => {
            await navigator.clipboard.writeText(lot.codes.map((c, i) => `${i + 1}. ${ecrireCodeSecours(c)}`).join("\n"));
            definirCopie(true);
          })
        }
      >
        {copie ? "Codes copiés" : "Copier les codes"}
      </button>
      <Erreur texte={erreur} />
    </>
  );
}

type Ouvert = "proteger" | "application" | "secours" | "mot" | "numero" | null;

/** Tout ce qui protège le compte, au même endroit. */
export function SecuriteDuCompte() {
  const [s, definir] = useState<Securite | null>(null);
  const [ouvert, definirOuvert] = useState<Ouvert>(null);
  const [aProuver, definirAProuver] = useState<(() => Promise<unknown>) | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const charger = async () => {
    definir(await api.securite.lire());
    definirOuvert(null);
  };
  useEffect(() => void lancer(charger), []);
  const retour = <a className="retour" href="#parametres">Retour aux paramètres</a>;
  if (!s)
    return (
      <>
        <h1>Sécurité</h1>
        <Erreur texte={erreur} />
        {retour}
      </>
    );

  /** Fait l'action, en demandant d'abord une preuve si la dernière est trop ancienne. */
  const changer = (action: () => Promise<Securite | void>) =>
    lancer(async () => {
      const faire = async () => {
        const nouveau = await action();
        if (nouveau) definir(nouveau);
      };
      try {
        await faire();
      } catch (e) {
        if (!(e instanceof Refus && e.code === "PREUVE")) throw e;
        definirAProuver(() => faire);
      }
    });
  const ouvrir = (quoi: Ouvert) =>
    changer(async () => {
      // La preuve se demande avant d'ouvrir le formulaire, pas après l'avoir rempli.
      const frais = await api.securite.lire();
      if (!frais.preuveValable) throw new Refus("PREUVE", "");
      definir(frais);
      definirOuvert(quoi);
    });
  const annuler = (
    <button
      className="lien"
      onClick={() => {
        definirAProuver(null);
        definirOuvert(null);
      }}
    >
      Annuler
    </button>
  );
  if (aProuver)
    return (
      <>
        <Preuve
          securite={s}
          fini={async (nouveau) => {
            definir(nouveau);
            await aProuver();
            definirAProuver(null);
          }}
        />
        {annuler}
      </>
    );
  const finirOuvert = async () => {
    await charger();
    await actualiserCompte();
  };
  if (ouvert === "proteger" || (s.niveau === "orange" && ouvert === null && !s.aUneCle && !s.application && s.demandes.length === 0))
    return (
      <>
        <Proteger securite={s} fini={finirOuvert} />
        {retour}
      </>
    );
  if (ouvert)
    return (
      <>
        {ouvert === "application" && <Application fini={(n) => (definir(n), definirOuvert(null))} retour={() => definirOuvert(null)} />}
        {ouvert === "secours" && <CodesSecours fini={(n) => (definir(n), definirOuvert(null))} />}
        {ouvert === "mot" && <NouveauMotDePasse securite={s} fini={(n) => (definir(n), definirOuvert(null))} />}
        {ouvert === "numero" && <Telephone remplacer={(n) => (definir(n), definirOuvert(null))} />}
        {annuler}
      </>
    );

  const numeroDemande = s.demandes.find((d) => d.type === "numero");
  return (
    <>
      <h1>Sécurité</h1>
      <Jauge niveau={s.niveau} />
      {s.niveau === "orange" && (
        <button className="bouton large" onClick={() => definirOuvert("proteger")}>
          Finir de protéger mon compte
        </button>
      )}
      <Erreur texte={erreur} />
      {s.demandes.map((d) => (
        <div key={d.id} className="message">
          <p>
            {d.type === "numero" ? `Votre numéro deviendra le ${d.valeur}` : "Quelqu’un demande à récupérer votre compte"} le{" "}
            {date(d.disponibleLe)} à {heure(d.disponibleLe)}. Si ce n’est pas vous, annulez et changez votre mot de passe.
          </p>
          <button className="bouton creux" disabled={enCours} onClick={() => void changer(() => api.securite.annuler(d.id))}>
            Annuler cette demande
          </button>
        </div>
      ))}
      <ul className="liste">
        {s.email && (
          <li>
            <div className="pousse">
              E-mail
              <p className="doux">{s.email}</p>
            </div>
          </li>
        )}
        <li>
          <div className="pousse">
            Numéro
            <p className="doux">{s.telephone}</p>
          </div>
          {s.aMotDePasse && !numeroDemande && (
            <button className="bouton creux" aria-label="Changer de numéro" onClick={() => void ouvrir("numero")}>
              Changer
            </button>
          )}
        </li>
        {s.aMotDePasse && (
          <li>
            <div className="pousse">Mot de passe</div>
            <button className="bouton creux" aria-label="Changer de mot de passe" onClick={() => void ouvrir("mot")}>
              Changer
            </button>
          </li>
        )}
      </ul>

      {s.niveau === "vert" && (
        <section className="pile">
          <h2>Double facteur</h2>
          <ul className="liste">
            {s.cles.map((c) => (
              <li key={c.id}>
                <div className="pousse">
                  Empreinte ou visage
                  <p className="doux">
                    {c.nom}, ajouté le {date(c.creeLe)}
                  </p>
                </div>
                {(s.cles.length > 1 || s.application) && (
                  <button className="lien" disabled={enCours} onClick={() => void changer(() => api.securite.retirerCle(c.id))}>
                    Retirer
                  </button>
                )}
              </li>
            ))}
            {empreintePossible() && (
              <li>
                <button className="lien" disabled={enCours} onClick={() => void changer(() => ajouterEmpreinte(nomAppareil()))}>
                  Ajouter l’empreinte ou le visage de cet appareil
                </button>
              </li>
            )}
            <li>
              <div className="pousse">
                Application de codes
                <p className="doux">{s.application ? "Active" : "Non utilisée"}</p>
              </div>
              {!s.application ? (
                <button className="bouton creux" onClick={() => void ouvrir("application")}>
                  Ajouter
                </button>
              ) : (
                s.cles.length > 0 && (
                  <button className="lien" disabled={enCours} onClick={() => void changer(() => api.securite.retirerApplication())}>
                    Retirer
                  </button>
                )
              )}
            </li>
            <li>
              <div className="pousse">
                Codes de secours
                <p className="doux">{s.codesRestants} encore valables</p>
              </div>
              <button className="bouton creux" aria-label="Refaire mes codes de secours" onClick={() => void ouvrir("secours")}>
                Refaire
              </button>
            </li>
          </ul>
        </section>
      )}

      <section className="pile">
        <h2>Mes appareils</h2>
        <ul className="liste">
          {s.appareils.map((a) => (
            <li key={a.id}>
              <div className="pousse">
                {a.nom}
                <p className="doux">
                  {a.ici ? "Cet appareil" : a.bloque ? "Bloqué" : `Vu le ${date(a.vuLe)} à ${heure(a.vuLe)}`}
                </p>
              </div>
              {a.bloque ? (
                <button className="lien" disabled={enCours} onClick={() => void changer(() => api.securite.appareil(a.id, "debloquer"))}>
                  Débloquer
                </button>
              ) : (
                !a.ici && (
                  <>
                    <button className="lien" disabled={enCours} onClick={() => void changer(() => api.securite.appareil(a.id, "couper"))}>
                      Déconnecter
                    </button>
                    <button
                      className="bouton creux"
                      disabled={enCours}
                      onClick={() =>
                        void changer(async () => {
                          const nouveau = await api.securite.appareil(a.id, "bloquer");
                          definir(nouveau);
                          // Un inconnu est entré : il connaît le mot de passe.
                          if (nouveau.aMotDePasse) definirOuvert("mot");
                        })
                      }
                    >
                      Ce n’est pas moi
                    </button>
                  </>
                )
              )}
            </li>
          ))}
        </ul>
      </section>

      {s.evenements.length > 0 && (
        <section className="pile">
          <h2>Activité récente</h2>
          <ul className="liste">
            {s.evenements.slice(0, 10).map((e) => (
              <li key={e.id}>
                <div className="pousse">
                  {EVENEMENTS[e.type]}
                  <p className="doux">
                    {e.detail && `${e.detail}, `}le {date(e.quand)} à {heure(e.quand)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="doux">Le service client de Fiessou ne peut ni retirer votre double facteur, ni changer votre numéro.</p>
      {retour}
    </>
  );
}
