import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  aVerifier,
  DUREES,
  ecrireCodeLicence,
  formaterF,
  lireCodeLicence,
  lireLicence,
  METIERS,
  modulesPour,
  nomAchat,
  nouvelId,
  PAIEMENTS,
  plusGrande,
  prixAcces,
  prixChangement,
  prixLicence,
  RAPPELS,
  refusAcces,
  TAILLES,
  type Achat,
  type Commande,
  type Duree,
  type Entreprise,
  type MaLicence,
  type Offre,
  type Paiement,
  type Taille,
} from "@fiessou/noyau";

import { api, HorsLigne, Refus } from "../api.ts";
import { activerLicence, actualiserCompte, codeGarde, garderCode } from "../magasin.ts";
import { Erreur, useAction, type PropsEcran } from "../outils.tsx";
import { Connexion, Formulaire } from "./Acces.tsx";
import { Jauge } from "./Protection.tsx";

const JOUR = 86_400_000;
const jour = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const personnes = (n: number) => `${n} utilisateur${n > 1 ? "s" : ""}`;
const TOUTES = Object.keys(TAILLES) as Taille[];
const nbModules = (e: Entreprise, taille: Taille) => modulesPour({ ...e, taille }).length;

/** Prévenir sans bloquer : seul le propriétaire apprend ce qui concerne la licence. */
export function BandeauLicence({ entreprise: e, accueil }: { entreprise: Entreprise; accueil: boolean }) {
  if (!e.licence) return null;
  const { jusqua, fin } = e.licence;
  const maintenant = Date.now();
  const ferme = jusqua === null || maintenant >= jusqua;
  if (e.role !== "proprietaire")
    return ferme ? <p className="message">L’enregistrement est en pause. Vous pouvez tout lire. Prévenez le propriétaire.</p> : null;
  if (jusqua === null)
    return (
      <p className="message">
        Vous visitez {e.nom}. <a href="#licence">Choisissez votre formule pour commencer à enregistrer</a>
      </p>
    );
  if (ferme)
    return (
      <p className="message">
        Votre licence est terminée. Rien n’est effacé et vous pouvez tout lire. <a href="#licence">Prolongez pour enregistrer de nouveau</a>
      </p>
    );
  if (!fin) return null;
  if (maintenant >= fin)
    return (
      <p className="message">
        Votre licence est terminée. Vous pouvez encore enregistrer jusqu’au {jour(jusqua)}. <a href="#licence">Prolonger ma licence</a>
      </p>
    );
  const jours = Math.ceil((fin - maintenant) / JOUR);
  if (!accueil || jours > RAPPELS[0]) return null;
  return (
    <p className="message">
      {jours > 1 ? `Votre licence finit dans ${jours} jours.` : "Votre licence finit aujourd’hui."} Vos jours restants sont gardés.{" "}
      <a href="#licence">Prolonger ma licence</a>
    </p>
  );
}

type Etape = "etat" | "achat" | "formule" | "acces" | "code";

export function Licence({ etat, vue }: PropsEcran) {
  const e = etat.entreprise!;
  const [l, definir] = useState<MaLicence | null>(null);
  const [etape, definirEtape] = useState<Etape>("etat");
  const [ouverte, definirOuverte] = useState(false);
  const { erreur, lancer } = useAction();
  const charger = async () => definir(await api.licence.lire(e.id));
  useEffect(() => void lancer(charger), []);
  const enAttente = l?.commandes.find((c) => c.statut === "attente") ?? null;
  // Un virement validé chez Fiessou s'affiche ici sans rien toucher.
  useEffect(() => {
    if (!enAttente) return;
    const minuterie = setInterval(() => void charger().catch(() => undefined), 20_000);
    return () => clearInterval(minuterie);
  }, [enAttente?.id]);

  if (vue.sessionFinie) return <Connexion />;
  const retour = <a className="retour" href="#parametres">Retour aux paramètres</a>;
  const annuler = (
    <button className="retour" onClick={() => definirEtape("etat")}>
      Retour
    </button>
  );
  const commandee = (nouveau: MaLicence) => {
    definir(nouveau);
    // Une fois payée ou annulée, la commande laisse place à la licence.
    definirEtape("etat");
  };
  const activee = async () => {
    await charger();
    definirEtape("etat");
    definirOuverte(true);
  };
  if (etape === "code")
    return (
      <>
        <SaisirCode finie={activee} />
        {annuler}
      </>
    );
  if (!l)
    return (
      <>
        <h1>Licence</h1>
        <Erreur texte={erreur} />
        {erreur && (
          <>
            <p>Acheter ou prolonger une licence demande Internet. Votre travail, lui, continue ici.</p>
            <button className="bouton large" onClick={() => void lancer(charger)}>
              Réessayer
            </button>
            <button className="lien" onClick={() => definirEtape("code")}>
              J’ai un code de licence
            </button>
          </>
        )}
        {retour}
      </>
    );

  const { etat: situation, periode, fin, jusqua, jours } = lireLicence(l.periodes, Date.now());
  const vert = vue.compte!.niveau === "vert";
  if (!vert)
    return (
      <>
        <h1>Licence</h1>
        <Jauge niveau="orange" />
        <p>Veuillez sécuriser votre compte pour pouvoir effectuer un abonnement.</p>
        <a className="bouton large" href="#securite">
          Sécuriser mon compte
        </a>
        <Formules offre={l.offre} e={e} />
        {retour}
      </>
    );
  if (enAttente)
    return (
      <>
        <EnAttente c={enAttente} e={e} l={l} changee={definir} />
        {retour}
      </>
    );
  const aActiver = l.commandes.filter((c) => c.code && !c.activeeLe);
  if (etape === "achat" || (situation === "aucune" && aActiver.length === 0))
    return (
      <>
        <Achat l={l} e={e} commandee={commandee} recharger={charger} />
        {situation === "aucune" ? (
          <>
            <button className="lien" onClick={() => definirEtape("code")}>
              J’ai déjà un code de licence
            </button>
            {retour}
          </>
        ) : (
          annuler
        )}
      </>
    );
  if (etape === "formule" && periode)
    return (
      <>
        <ChangerFormule l={l} e={e} actuelle={periode.taille} commandee={commandee} recharger={charger} />
        {annuler}
      </>
    );
  if (etape === "acces" && periode)
    return (
      <>
        <PlusUtilisateurs l={l} e={e} commandee={commandee} recharger={charger} versFormule={() => definirEtape("formule")} />
        {annuler}
      </>
    );

  const plusHaut = periode && situation === "active" ? TOUTES.filter((t) => plusGrande(t, periode.taille)) : [];
  const suivante = l.periodes.find((p) => p.debut > Date.now());
  return (
    <>
      <h1>{periode ? `Formule ${TAILLES[periode.taille].nom}` : "Licence"}</h1>
      {ouverte && fin && (
        <p className="message bien" role="status">
          {e.nom} est ouvert. Votre licence est valable jusqu’au {jour(fin)}.
        </p>
      )}
      <Erreur texte={erreur} />
      {aActiver.map((c) => (
        <CodePret key={c.id} c={c} e={e} finie={activee} />
      ))}
      {periode && fin && (
        <div className="caisse">
          {situation === "active" ? (
            <>
              <b>
                {jours} jour{jours > 1 ? "s" : ""}
              </b>
              <span>Jusqu’au {jour(fin)}</span>
            </>
          ) : (
            <>
              <b>Terminée</b>
              <span>
                {situation === "grace"
                  ? `Vous pouvez encore enregistrer jusqu’au ${jour(jusqua!)}.`
                  : "Rien n’est effacé et vous pouvez tout lire. L’enregistrement est en pause."}
              </span>
            </>
          )}
        </div>
      )}
      {periode && (
        <button className="bouton large" onClick={() => definirEtape("achat")}>
          Prolonger
        </button>
      )}
      {periode && (
        <ul className="liste">
          <li>
            <div className="pousse">
              Utilisateurs
              <p className="doux">
                {l.utilisateurs} sur {periode.inclus + periode.plus}
                {periode.plus > 0 && `, dont ${periode.plus} en plus`}
              </p>
            </div>
            {situation === "active" && (
              <button className="bouton creux" aria-label="Ajouter des utilisateurs" onClick={() => definirEtape("acces")}>
                Ajouter
              </button>
            )}
          </li>
          <li>
            <div className="pousse">
              Contenu
              <p className="doux">
                {nbModules(e, periode.taille)} modules, {METIERS[e.metier].toLowerCase()}
              </p>
            </div>
            {plusHaut.length > 0 && (
              <button className="bouton creux" aria-label="Changer de formule" onClick={() => definirEtape("formule")}>
                Changer
              </button>
            )}
          </li>
          {suivante && suivante.taille !== periode.taille && (
            <li>
              <div className="pousse">
                Ensuite, formule {TAILLES[suivante.taille].nom}
                <p className="doux">À partir du {jour(suivante.debut)}</p>
              </div>
            </li>
          )}
        </ul>
      )}
      <button className="lien" onClick={() => definirEtape("code")}>
        J’ai un code de licence
      </button>
      <Achats commandes={l.commandes} />
      <p className="doux">Vous seul voyez cette page : vos collaborateurs ne voient ni le prix ni le code.</p>
      {retour}
    </>
  );
}

const STATUTS = { attente: "En attente", payee: "Payé", annulee: "Annulé" };
function Achats({ commandes }: { commandes: Commande[] }) {
  if (commandes.length === 0) return null;
  return (
    <section className="pile">
      <h2>Mes achats</h2>
      <ul className="liste">
        {commandes.map((c) => (
          <li key={c.id}>
            <div className="pousse">
              {nomAchat(c.achat)}
              <p className="doux">
                {c.reference}, {PAIEMENTS[c.paiement]}, le {jour(c.payeeLe ?? c.creeLe)}
                {c.code && <span className="bloc">Code {ecrireCodeLicence(c.code)}</span>}
              </p>
            </div>
            <div>
              <b>{formaterF(c.montant)}</b>
              <p className="doux">{STATUTS[c.statut]}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const detailFormule = (o: Offre, e: Entreprise, t: Taille) => `${personnes(o.formules[t].inclus)}, ${nbModules(e, t)} modules`;
const Formules = ({ offre, e }: { offre: Offre; e: Entreprise }) => (
  <ul className="liste">
    {TOUTES.map((t) => (
      <li key={t}>
        <div className="pousse">
          {TAILLES[t].nom}
          <p className="doux">{detailFormule(offre, e, t)}</p>
        </div>
        <b>{formaterF(offre.formules[t].parMois)} par mois</b>
      </li>
    ))}
  </ul>
);

interface PropsAchat {
  l: MaLicence;
  e: Entreprise;
  commandee: (l: MaLicence) => void;
  recharger: () => Promise<void>;
}

/** Métier, puis taille, durée et paiement : une question par écran. */
function Achat({ l, e, commandee, recharger }: PropsAchat) {
  const derniere = l.periodes.at(-1);
  const [etape, definirEtape] = useState<"formule" | "duree" | "payer">("formule");
  const [taille, definirTaille] = useState<Taille>(derniere?.taille ?? e.taille);
  const [mois, definirMois] = useState<Duree>(derniere?.mois ?? 1);
  const minimum = Math.max(0, l.utilisateurs - l.offre.formules[taille].inclus);
  const [voulu, definirVoulu] = useState(derniere?.plus ?? 0);
  const plus = Math.max(minimum, voulu);
  const refus = refusAcces(l.offre, taille, plus);
  const choisirTaille = (t: Taille) => {
    definirTaille(t);
    definirVoulu(t === derniere?.taille ? derniere.plus : 0);
  };

  if (etape === "formule") {
    const trop = refusAcces(l.offre, taille, minimum);
    return (
      <>
        <div className="serre">
          <h1>{derniere ? "Prolonger ma licence" : "Combien êtes-vous ?"}</h1>
          <p className="doux">
            {METIERS[e.metier]}. Un utilisateur est une personne qui ouvre Fiessou, vous compris. Un employé sans accès ne coûte rien.
          </p>
        </div>
        <fieldset className="pile">
          <legend className="cache">Formule</legend>
          {TOUTES.map((t) => (
            <label key={t} className="option carte">
              <input type="radio" name="taille" checked={taille === t} onChange={() => choisirTaille(t)} />
              <span className="pousse">
                <strong>{TAILLES[t].nom}</strong>
                <span className="doux bloc">{TAILLES[t].question}</span>
                <span className="doux bloc">{detailFormule(l.offre, e, t)}</span>
              </span>
              <strong>
                {formaterF(l.offre.formules[t].parMois)}
                <span className="doux bloc">par mois</span>
              </strong>
            </label>
          ))}
        </fieldset>
        <details>
          <summary>Voir les modules de la formule {TAILLES[taille].nom}</summary>
          <p>
            {modulesPour({ ...e, taille })
              .map((m) => m.nom)
              .join(", ")}
          </p>
        </details>
        {trop && (
          <p className="message">
            Vous êtes déjà {l.utilisateurs}. {trop}
          </p>
        )}
        <button className="bouton large" disabled={!!trop} onClick={() => definirEtape("duree")}>
          Continuer
        </button>
      </>
    );
  }
  const prix = (d: Duree) => prixLicence(l.offre, taille, d, plus);
  const { inclus, plafond } = l.offre.formules[taille];
  if (etape === "duree")
    return (
      <>
        <h1>Pour combien de temps ?</h1>
        <fieldset className="pile">
          <legend className="cache">Durée</legend>
          {([1, 6, 12] as const).map((d) => (
            <label key={d} className="option carte">
              <input type="radio" name="mois" checked={mois === d} onChange={() => definirMois(d)} />
              <span className="pousse">
                <strong>{DUREES[d]}</strong>
                {prix(1) * d > prix(d) && <span className="doux bloc">Vous économisez {formaterF(prix(1) * d - prix(d))}</span>}
              </span>
              <strong>{formaterF(prix(d))}</strong>
            </label>
          ))}
        </fieldset>
        <div className="entre">
          <span>
            Utilisateurs
            <span className="doux bloc">
              {inclus} inclus{plafond !== null && `, ${plafond} au plus`}
            </span>
          </span>
          <span className="compteur" role="group" aria-label="Nombre d’utilisateurs">
            <button type="button" aria-label="Un utilisateur de moins" disabled={plus <= minimum} onClick={() => definirVoulu(plus - 1)}>
              −
            </button>
            <output>{inclus + plus}</output>
            <button
              type="button"
              aria-label="Un utilisateur de plus"
              disabled={refusAcces(l.offre, taille, plus + 1) !== null}
              onClick={() => definirVoulu(plus + 1)}
            >
              +
            </button>
          </span>
        </div>
        <Erreur texte={refus} />
        <button className="bouton large" disabled={!!refus} onClick={() => definirEtape("payer")}>
          Continuer
        </button>
        <button className="lien" onClick={() => definirEtape("formule")}>
          Changer de formule
        </button>
      </>
    );
  const encore = derniere && derniere.fin > Date.now() ? derniere.fin : null;
  return (
    <Payer
      l={l}
      e={e}
      commandee={commandee}
      recharger={recharger}
      achat={{ genre: "licence", taille, mois, plus }}
      montant={prix(mois)}
      modifier={() => definirEtape("duree")}
    >
      <li>
        <div className="pousse">Utilisateurs</div>
        {inclus + plus}
      </li>
      <li>
        <div className="pousse">Début</div>
        {encore ? `Le ${jour(encore)}, à la suite` : "Quand vous activez le code"}
      </li>
    </Payer>
  );
}

function ChangerFormule({ l, e, actuelle, commandee, recharger }: PropsAchat & { actuelle: Taille }) {
  const possibles = TOUTES.filter((t) => plusGrande(t, actuelle));
  const [taille, definirTaille] = useState(possibles[0]!);
  const maintenant = Date.now();
  return (
    <Payer
      l={l}
      e={e}
      commandee={commandee}
      recharger={recharger}
      achat={{ genre: "formule", taille }}
      montant={prixChangement(l.offre, l.periodes, taille, maintenant)}
      titre="Passer à une formule plus grande"
      aide="Vous payez seulement la différence, pour les jours qui restent. La date de fin et vos données ne changent pas."
      avant={possibles.map((t) => (
        <label key={t} className="option carte">
          <input type="radio" name="taille" checked={taille === t} onChange={() => definirTaille(t)} />
          <span className="pousse">
            <strong>{TAILLES[t].nom}</strong>
            <span className="doux bloc">{detailFormule(l.offre, e, t)}</span>
          </span>
        </label>
      ))}
    >
      <li>
        <div className="pousse">Nouveaux modules</div>
        {nbModules(e, taille) - nbModules(e, actuelle)}
      </li>
    </Payer>
  );
}

function PlusUtilisateurs({ l, e, commandee, recharger, versFormule }: PropsAchat & { versFormule: () => void }) {
  const maintenant = Date.now();
  const periode = lireLicence(l.periodes, maintenant).periode!;
  const { plafond } = l.offre.formules[periode.taille];
  const places = periode.inclus + periode.plus;
  const lots = l.offre.acces.filter((a) => a.formules.includes(periode.taille) && (plafond === null || places + a.nombre <= plafond));
  const [nombre, definirNombre] = useState(lots[0]?.nombre ?? 0);
  if (lots.length === 0)
    return (
      <>
        <h1>Ajouter des utilisateurs</h1>
        <p>
          La formule {TAILLES[periode.taille].nom} va jusqu’à {plafond} utilisateurs, et vous avez ces {places} places.
        </p>
        <button className="bouton large" onClick={versFormule}>
          Voir la formule au-dessus
        </button>
      </>
    );
  return (
    <Payer
      l={l}
      e={e}
      commandee={commandee}
      recharger={recharger}
      achat={{ genre: "acces", nombre }}
      montant={prixAcces(l.offre, l.periodes, nombre, maintenant)}
      titre="Ajouter des utilisateurs"
      aide={`Vous avez ${places} places, ${l.utilisateurs} utilisée${l.utilisateurs > 1 ? "s" : ""}. Vous payez seulement les jours qui restent.`}
      avant={lots.map((a) => (
        <label key={a.nombre} className="option carte">
          <input type="radio" name="nombre" checked={nombre === a.nombre} onChange={() => definirNombre(a.nombre)} />
          <strong className="pousse">{personnes(a.nombre)}</strong>
          <span className="doux">{formaterF(a.parMois)} par mois</span>
        </label>
      ))}
    >
      <li>
        <div className="pousse">Jusqu’au</div>
        {jour(l.periodes.at(-1)!.fin)}
      </li>
    </Payer>
  );
}

/** Le récapitulatif et le moyen de paiement, pour tout achat. */
function Payer({
  l,
  e,
  commandee,
  recharger,
  achat,
  montant,
  titre = "Vérifiez votre achat",
  aide,
  avant,
  modifier,
  children,
}: PropsAchat & {
  achat: Achat;
  montant: number;
  titre?: string;
  aide?: string;
  avant?: ReactNode;
  modifier?: () => void;
  children: ReactNode;
}) {
  // Le même identifiant sert si l'on réessaie après une coupure : jamais deux commandes.
  const id = useRef(nouvelId());
  const moyens = (Object.keys(PAIEMENTS) as Paiement[]).filter((p) => l.essai || aVerifier(p));
  const [paiement, definirPaiement] = useState<Paiement>(moyens[0]!);
  const { enCours, erreur, lancer } = useAction();
  const payer = async () => {
    try {
      commandee(await api.licence.commander(e.id, { id: id.current, achat, paiement, montant }));
    } catch (x) {
      if (x instanceof Refus && x.code === "PRIX_CHANGE") await recharger();
      throw x;
    }
  };
  return (
    <>
      <div className="serre">
        <h1>{titre}</h1>
        {aide && <p className="doux">{aide}</p>}
      </div>
      {avant && <fieldset className="pile">{avant}</fieldset>}
      <div className="caisse">
        <span>À payer</span>
        <b>{formaterF(montant)}</b>
        <span>{nomAchat(achat)}</span>
      </div>
      <ul className="liste">
        <li>
          <div className="pousse">Activité</div>
          {e.nom}
        </li>
        {children}
      </ul>
      <fieldset>
        <legend>
          <h2>Comment payez-vous ?</h2>
        </legend>
        {moyens.map((p) => (
          <label key={p} className="option">
            <input type="radio" name="paiement" checked={paiement === p} onChange={() => definirPaiement(p)} />
            {PAIEMENTS[p]}
          </label>
        ))}
      </fieldset>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours} onClick={() => void lancer(payer)}>
        {enCours ? "Un instant…" : aVerifier(paiement) ? "Commander" : `Payer ${formaterF(montant)}`}
      </button>
      {modifier && (
        <button className="lien" onClick={modifier}>
          Modifier
        </button>
      )}
    </>
  );
}

function EnAttente({ c, e, l, changee }: { c: Commande; e: Entreprise; l: MaLicence; changee: (l: MaLicence) => void }) {
  const { enCours, erreur, lancer } = useAction();
  const manuel = aVerifier(c.paiement);
  const suite = c.achat.genre === "licence" ? "Votre code arrive ici et par e-mail" : "Le changement s’applique";
  return (
    <>
      <div className="serre">
        <h1>{manuel ? "Votre commande est enregistrée" : "Confirmez sur votre téléphone"}</h1>
        <p className="doux">
          {nomAchat(c.achat)}, pour {e.nom}
        </p>
      </div>
      <div className="caisse">
        <span>{manuel ? "Citez cette référence avec votre paiement" : PAIEMENTS[c.paiement]}</span>
        <b>{manuel ? c.reference : formaterF(c.montant)}</b>
        {manuel && (
          <span>
            {PAIEMENTS[c.paiement]}, {formaterF(c.montant)}
          </span>
        )}
      </div>
      {manuel ? (
        <p>
          {c.paiement === "especes"
            ? "Remettez l’argent à un agent Fiessou, contre un reçu."
            : "Notre équipe vous donne les coordonnées bancaires."}{" "}
          {suite} dès que nous avons reçu l’argent.
        </p>
      ) : (
        <p>Vous confirmez avec votre code secret, sur votre téléphone, jamais ici. {suite} aussitôt. Ne payez pas deux fois.</p>
      )}
      {l.essai && !manuel && (
        <div className="message pile">
          <p>Mode d’essai : le mobile money n’est pas encore relié. Aucun argent ne bouge.</p>
          <button
            className="bouton creux"
            disabled={enCours}
            onClick={() =>
              void lancer(async () => {
                changee(await api.licence.payerEssai(e.id, c.id));
                await actualiserCompte();
              })
            }
          >
            Simuler un paiement reçu
          </button>
        </div>
      )}
      <Erreur texte={erreur} />
      <button className="lien" disabled={enCours} onClick={() => void lancer(async () => changee(await api.licence.annuler(e.id, c.id)))}>
        Annuler cette commande
      </button>
    </>
  );
}

function CodePret({ c, e, finie }: { c: Commande; e: Entreprise; finie: () => Promise<void> }) {
  const [copie, definirCopie] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const code = ecrireCodeLicence(c.code!);
  return (
    <div className="carte pile">
      <div className="serre">
        <h2>Votre code de licence</h2>
        <p className="code-licence">{code}</p>
        <p className="doux">
          {nomAchat(c.achat)}. Il est aussi parti par e-mail. La durée commence quand vous l’activez, ou à la suite de votre licence en cours.
        </p>
      </div>
      <Erreur texte={erreur} />
      <button
        className="bouton large"
        disabled={enCours}
        onClick={() =>
          void lancer(async () => {
            await activerLicence(c.code!);
            await finie();
          })
        }
      >
        Activer pour {e.nom}
      </button>
      <button
        className="lien"
        onClick={() =>
          void lancer(async () => {
            await navigator.clipboard.writeText(code);
            definirCopie(true);
          })
        }
      >
        {copie ? "Code copié" : "Copier le code"}
      </button>
    </div>
  );
}

function SaisirCode({ finie }: { finie: () => Promise<void> }) {
  const [garde, definirGarde] = useState(codeGarde);
  if (garde)
    return (
      <>
        <div className="serre">
          <h1>Il faut Internet pour activer</h1>
          <p>Votre code n’est pas perdu. Il est gardé ici et s’activera au retour du réseau.</p>
          <p className="code-licence">{ecrireCodeLicence(garde)}</p>
        </div>
        <button
          className="lien"
          onClick={() => {
            garderCode(null);
            definirGarde(null);
          }}
        >
          Oublier ce code
        </button>
      </>
    );
  return (
    <Formulaire
      titre="Tapez votre code de licence"
      aide="Les tirets et les minuscules n’ont pas d’importance."
      bouton="Activer"
      action={async (champ) => {
        const lu = lireCodeLicence(champ("code"));
        if ("erreur" in lu) throw new Error(lu.erreur);
        try {
          await activerLicence(lu.code);
        } catch (x) {
          if (!(x instanceof HorsLigne)) throw x;
          garderCode(lu.code);
          return definirGarde(lu.code);
        }
        await finie();
      }}
    >
      <label className="champ">
        Code de licence
        <input
          name="code"
          required
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="FIES-BTE12-XXXXX-XXXXX"
        />
      </label>
    </Formulaire>
  );
}

