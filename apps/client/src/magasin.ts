import { useSyncExternalStore } from "react";

import {
  FICHIER_MAX,
  MOTIF_AVANCE,
  nouvelId,
  refusLicence,
  synchroniser,
  typeDeFichier,
  type Compte,
  type Corps,
  type Etat,
  type Fichier,
  type FiltreJournal,
  type FiltreTransactions,
  type Moyen,
  type Personne,
  type Reglages,
  type Securite,
  type TypeOperation,
} from "@fiessou/noyau";

import { AccesRetire, api, HorsLigne, Refus, SessionFinie } from "./api.ts";
import { DEMO } from "./demo.ts";
import { ouvrirStockage, type DepotDistant, type Stockage } from "./depot.ts";
import { oublierEnseigne } from "./marque.ts";
import { aUnCode, oublierVerrou, REPOS } from "./verrou.ts";

export interface Vue {
  phase: "ouverture" | "autre-onglet" | "impossible" | "pret";
  compte: Compte | null;
  /** Activité ouverte à l'écran. */
  courante: string | null;
  etat: Etat | null;
  /** Le code court est demandé. */
  verrouille: boolean;
  /** Accès retiré alors que des ventes attendaient encore sur cet appareil. */
  orphelines: Orpheline[];
  /** Mesuré par de vraies réponses du serveur, pas par l'icône réseau de l'appareil. */
  enLigne: boolean | null;
  retour: boolean;
  enCours: boolean;
  sessionFinie: boolean;
  /** La connexion n'est pas terminée : il manque une preuve, un accord ou un choix. */
  securite: Securite | null;
  /** Le serveur attend une étape de sécurité avant de recevoir la suite. Le travail continue ici. */
  aTerminer: boolean;
  /** Trop longtemps sans Internet, ou une horloge reculée : il faut joindre le serveur. */
  tropLoin: boolean;
  erreur: string | null;
}

export interface Orpheline {
  id: string;
  nom: string;
}

let vue: Vue = {
  phase: "ouverture",
  compte: null,
  courante: null,
  etat: null,
  verrouille: aUnCode(),
  orphelines: [],
  enLigne: null,
  retour: false,
  enCours: false,
  sessionFinie: false,
  securite: null,
  aTerminer: false,
  tropLoin: false,
  erreur: null,
};
const abonnes = new Set<() => void>();
const changer = (partie: Partial<Vue>) => {
  vue = { ...vue, ...partie };
  for (const prevenir of abonnes) prevenir();
};
export const useVue = () =>
  useSyncExternalStore(
    (prevenir) => (abonnes.add(prevenir), () => abonnes.delete(prevenir)),
    () => vue,
  );

let stockage: Stockage;
const depotCourant = () => stockage.depot(vue.courante!);

/** Le compte reste lisible sans réseau. Les ventes, elles, sont dans SQLite. */
const CLE = "fiessou-compte";
const garder = (compte: Compte | null, courante: string | null, orphelines = vue.orphelines) => {
  if (compte) localStorage.setItem(CLE, JSON.stringify({ compte, courante, orphelines }));
  else {
    localStorage.removeItem(CLE);
    localStorage.removeItem(VU);
    oublierVerrou();
  }
  changer({ compte, courante, orphelines });
};

const RYTHME = 15_000;

/**
 * Un téléphone volé et tenu hors ligne ne reste pas ouvert pour toujours :
 * quinze jours sans joindre le serveur, et l'écran attend Internet.
 */
const HORS_LIGNE_MAX = 15 * 24 * 3600_000;
const VU = "fiessou-vu";
const noterVu = () => {
  localStorage.setItem(VU, String(Date.now()));
  if (vue.tropLoin) changer({ tropLoin: false });
};
function verifierVu() {
  const vu = Number(localStorage.getItem(VU));
  if (DEMO || !vue.compte) return;
  if (!vu) return noterVu();
  const ecart = Date.now() - vu;
  const tropLoin = ecart > HORS_LIGNE_MAX || ecart < -24 * 3600_000;
  if (tropLoin !== vue.tropLoin) changer({ tropLoin });
}
/** Une connexion commencée se retrouve après une fermeture : un employé attend parfois l'accord de son patron. */
const EN_COURS = "fiessou-connexion";

const debutDuJour = () => new Date().setHours(0, 0, 0, 0);
async function rafraichir() {
  const courante = vue.courante;
  const etat = courante ? await stockage.depot(courante).etat(debutDuJour()) : null;
  // L'utilisateur a pu changer d'activité pendant la lecture.
  if (courante === vue.courante) changer({ etat });
}

export async function demarrer() {
  // Un seul onglet ouvre la base. Un second attend que le premier se ferme.
  await new Promise<void>((pris) => {
    void navigator.locks.request("fiessou", { ifAvailable: true }, (verrou) => {
      if (verrou) return (pris(), new Promise(() => undefined));
      changer({ phase: "autre-onglet" });
      void navigator.locks.request("fiessou", () => (pris(), new Promise(() => undefined)));
    });
  });
  try {
    changer({ phase: "ouverture" });
    stockage = ouvrirStockage();
    await stockage.pret();
    const garde = JSON.parse(localStorage.getItem(CLE) ?? "null") as {
      compte: Compte;
      courante: string | null;
      orphelines: Orpheline[];
    } | null;
    if (garde) garder(garde.compte, garde.courante, garde.orphelines);
    await rafraichir();
  } catch (erreur) {
    console.error(erreur);
    return changer({ phase: "impossible" });
  }
  verifierVu();
  if (!vue.compte && localStorage.getItem(EN_COURS)) await terminerEntree().catch(() => undefined);
  changer({ phase: "pret" });
  // Demande au navigateur de ne pas effacer la base pour gagner de la place.
  void navigator.storage?.persist?.();
  if (vue.compte) void actualiserCompte().catch(signaler);
  void synchroMaintenant();
  setInterval(() => document.visibilityState === "visible" && void synchroMaintenant(), RYTHME);
  addEventListener("online", () => void synchroMaintenant());
  addEventListener("offline", () => vue.compte && changer({ enLigne: false, retour: false }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void rafraichir();
    // Un accès donné ou changé entre-temps apparaît ainsi sans rien faire.
    if (vue.compte && !vue.sessionFinie) void actualiserCompte().catch(signaler);
    else if (vue.securite?.blocage === "appareil") void terminerEntree().catch(() => undefined);
    verifierVu();
    void synchroMaintenant();
  });
  surveillerRepos();
}

function surveillerRepos() {
  let dernierGeste = Date.now();
  const voir = () => {
    if (aUnCode() && !vue.verrouille && Date.now() - dernierGeste > REPOS) changer({ verrouille: true });
  };
  const geste = () => {
    voir();
    dernierGeste = Date.now();
  };
  // En capture : l'écran se ferme avant que le geste n'atteigne un bouton.
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, geste, { capture: true });
  document.addEventListener("visibilitychange", voir);
  setInterval(voir, 10_000);
}

export const deverrouiller = () => changer({ verrouille: false });

export function nomAppareil() {
  const a = navigator.userAgent;
  if (/Android/.test(a)) return /Mobile/.test(a) ? "Téléphone Android" : "Tablette Android";
  if (/iPhone/.test(a)) return "iPhone";
  if (/iPad/.test(a) || (/Macintosh/.test(a) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Windows/.test(a)) return "Ordinateur Windows";
  if (/Macintosh/.test(a)) return "Mac";
  return "Ordinateur";
}

let enVol: Promise<void> | null = null;
let encore = false;
export function synchroMaintenant(): Promise<void> {
  if (enVol) {
    encore = true;
    return enVol;
  }
  enVol = (async () => {
    do {
      encore = false;
      await uneSynchro();
    } while (encore);
  })().finally(() => (enVol = null));
  return enVol;
}

/** Envoie les ventes de TOUTES les activités, pas seulement de celle affichée. */
async function uneSynchro() {
  if (!vue.compte || vue.sessionFinie || vue.aTerminer || vue.compte.entreprises.length === 0) return;
  changer({ enCours: true });
  try {
    for (const { id } of vue.compte.entreprises) await synchroniser(stockage.depot(id), (envoi) => api.synchro(id, envoi));
    const retour = vue.enLigne === false;
    noterVu();
    changer({ enLigne: true, erreur: null, ...(retour ? { retour } : {}) });
    await activerCodeGarde();
    if (retour) setTimeout(() => changer({ retour: false }), 5000);
  } catch (erreur) {
    if (erreur instanceof HorsLigne) changer({ enLigne: false, retour: false });
    else if (erreur instanceof SessionFinie) changer({ sessionFinie: true });
    else if (erreur instanceof AccesRetire) void actualiserCompte().catch(() => undefined);
    else if (estBloquee(erreur)) changer({ aTerminer: true });
    else changer({ erreur: (erreur as Error).message });
  } finally {
    changer({ enCours: false });
    await rafraichir();
  }
}

/** Licence finie : on lit tout, on n'enregistre plus. Le serveur le vérifie de nouveau. */
function exigerLicence(id = vue.courante) {
  const e = id === vue.courante ? vue.etat?.entreprise : vue.compte?.entreprises.find((x) => x.id === id);
  const raison = e && refusLicence(e, Date.now());
  if (raison) throw new Error(raison);
}

/** Un code tapé sans Internet attend ici, puis s'active au retour du réseau. */
const CODE = "fiessou-code-licence";
export const codeGarde = () => localStorage.getItem(CODE);
export const garderCode = (code: string | null) => (code ? localStorage.setItem(CODE, code) : localStorage.removeItem(CODE));

export async function activerLicence(code: string) {
  const { compte } = await api.licence.activer(code);
  garderCode(null);
  await recevoirCompte(compte);
}
async function activerCodeGarde() {
  const code = codeGarde();
  if (!code) return;
  try {
    await activerLicence(code);
  } catch (e) {
    if (e instanceof HorsLigne || e instanceof SessionFinie || estBloquee(e)) return;
    garderCode(null);
    changer({ erreur: `Votre code de licence n’a pas été accepté. ${(e as Error).message}` });
  }
}

/** Garde l'opération sur l'appareil, puis tente l'envoi sans faire attendre. */
export async function noter<T extends TypeOperation>(type: T, corps: Corps<T>, options?: { forcer?: boolean }): Promise<string> {
  exigerLicence();
  const id = await depotCourant().ajouter(type, corps, options);
  await rafraichir();
  void synchroMaintenant();
  return id;
}

export async function noterTout(operations: Parameters<DepotDistant["ajouterTout"]>[0]) {
  exigerLicence();
  await depotCourant().ajouterTout(operations);
  await rafraichir();
  void synchroMaintenant();
}

/** Envoie le fichier au serveur. Il se rattache ensuite à une fiche ou à un message. */
export async function deposerFichier(fichier: File): Promise<Fichier> {
  if (!typeDeFichier(fichier.name)) throw new Error("Ce format n’est pas accepté. Envoyez un PDF, une image, un document ou un tableur.");
  if (fichier.size > FICHIER_MAX) throw new Error("Ce fichier dépasse 10 Mo.");
  if (fichier.size === 0) throw new Error("Ce fichier est vide.");
  exigerLicence();
  try {
    return await api.deposer(vue.courante!, nouvelId(), fichier);
  } catch (e) {
    throw e instanceof HorsLigne ? new Error("Un fichier ne s’envoie qu’avec Internet. Réessayez une fois connecté.") : e;
  }
}
export const adresseFichier = (id: string) => api.adresseFichier(vue.courante!, id);

export const lireTransactions = (filtre: FiltreTransactions) => depotCourant().transactions(filtre);
export const lireJournal = (filtre: FiltreJournal) => depotCourant().journal(filtre);

/**
 * Le salaire est une dépense de l'activité qui paie, même si l'on regarde une
 * autre activité. Une avance retenue réduit ce qu'on verse, sans rien faire
 * entrer en caisse.
 */
export async function payerPersonne(p: Personne, montant: number, moyen: Moyen, retenue = 0) {
  const personne = { id: p.id, nom: p.nom };
  const operations: Parameters<DepotDistant["ajouterTout"]>[0] = [];
  if (montant > 0) operations.push({ type: "depense", corps: { montant, motif: "Salaire", moyen, personne } });
  if (retenue > 0) operations.push({ type: "avance.retenue", corps: { personne, montant: retenue } });
  exigerLicence(p.payeePar);
  await stockage.depot(p.payeePar).ajouterTout(operations);
  await rafraichir();
  void synchroMaintenant();
}

/** Ce qui a été versé et retenu ce mois-ci, et l'avance encore due. */
export async function salaireDuMois(p: Personne) {
  const jour = new Date();
  const debut = new Date(jour.getFullYear(), jour.getMonth(), 1).getTime();
  const depot = stockage.depot(p.payeePar);
  const versements = (await depot.journal({ personneId: p.id, debut })).filter((v) => v.motif !== MOTIF_AVANCE);
  return { verse: versements.reduce((s, v) => s + v.montant, 0), ...(await depot.avance(p.id, debut)) };
}

export const lirePhoto = (articleId: string) => depotCourant().photo(articleId);
export const lirePhotoFiche = (id: string) => depotCourant().photoFiche(id);
export const lireComptabilite = () => depotCourant().comptabilite();
export const lireActivites = () => depotCourant().activites();
export const lireTicket = (id: string) => depotCourant().ticket(id);

/** Range le compte reçu du serveur et prépare un dépôt par activité. */
export async function recevoirCompte(compte: Compte) {
  const garde = vue.compte;
  const connues = [...(garde?.entreprises ?? []), ...vue.orphelines];
  const orphelines: Orpheline[] = [];
  if (garde && garde.id !== compte.id) {
    // Un autre compte sur le même appareil : on ne jette jamais des ventes non envoyées.
    for (const e of connues) {
      if ((await stockage.depot(e.id).enAttente()) > 0) {
        await api.deconnecter();
        throw new Error(
          `Cet appareil garde des ventes de ${e.nom} à envoyer. Connectez-vous d’abord avec le compte de ${garde.nom} (${garde.email ?? garde.telephone}).`,
        );
      }
    }
    for (const e of connues) await stockage.depot(e.id).deconnecter();
    oublierVerrou();
  } else {
    for (const { id, nom } of connues) {
      if (compte.entreprises.some((e) => e.id === id)) continue;
      if ((await stockage.depot(id).enAttente()) > 0) orphelines.push({ id, nom });
      else await stockage.depot(id).deconnecter();
    }
  }
  for (const e of compte.entreprises) {
    const depot = stockage.depot(e.id);
    await depot.definirEntreprise(e);
    await depot.nommer(nomAppareil(), compte.nom);
  }
  const encoreLa = compte.entreprises.some((e) => e.id === vue.courante);
  garder(compte, encoreLa ? vue.courante : compte.entreprises.length === 1 ? compte.entreprises[0]!.id : null, orphelines);
  changer({ sessionFinie: false });
  await rafraichir();
  void synchroMaintenant();
}

/** Efface les ventes d'une activité dont l'accès a été retiré, si la personne le demande. */
export async function oublierOrpheline(id: string) {
  await stockage.depot(id).deconnecter(true);
  garder(
    vue.compte,
    vue.courante,
    vue.orphelines.filter((o) => o.id !== id),
  );
}

export async function actualiserCompte() {
  const compte = await api.compte();
  noterVu();
  await recevoirCompte(compte);
  changer({ aTerminer: false });
}
const estBloquee = (e: unknown) => e instanceof Refus && e.code === "SESSION_BLOQUEE";
const signaler = (e: unknown) => {
  if (e instanceof SessionFinie) changer({ sessionFinie: true });
  else if (estBloquee(e)) changer({ aTerminer: true });
};

/**
 * Après toute connexion : demande au serveur ce qu'il manque encore. Rend vrai
 * si le compte est ouvert ; sinon l'écran d'accès montre l'étape suivante.
 */
export async function terminerEntree({ appareilDeclare = false } = {}): Promise<boolean> {
  localStorage.setItem(EN_COURS, "oui");
  const securite = await api.securite.lire();
  const demander = !appareilDeclare && securite.niveau === "vert" && securite.aMotDePasse && securite.appareilNouveau;
  if (securite.blocage || demander) {
    changer({ securite });
    return false;
  }
  await actualiserCompte();
  localStorage.removeItem(EN_COURS);
  changer({ securite: null });
  return true;
}
/** Une étape vient de se finir : la suite s'affiche, ou l'application s'ouvre. */
export async function continuerEntree(options?: { appareilDeclare?: boolean }) {
  if (!(await terminerEntree(options))) return;
  // Prouver son identité remplace le code court oublié.
  if (vue.verrouille) {
    oublierVerrou();
    changer({ verrouille: false });
  }
}
/** Abandonne une connexion commencée. Un compte déjà ouvert ici garde son travail. */
export async function abandonnerEntree() {
  localStorage.removeItem(EN_COURS);
  await api.deconnecter().catch(() => undefined);
  changer({ securite: null, ...(vue.compte && { sessionFinie: true, aTerminer: false }) });
}

export async function ouvrirActivite(id: string | null) {
  garder(vue.compte, id);
  changer({ etat: null });
  await rafraichir();
}

export async function regler(reglages: Reglages) {
  await recevoirCompte(await api.regler(vue.courante!, reglages));
}

export async function retirer(appareil: string) {
  await api.retirerAppareil(vue.courante!, appareil);
  await synchroMaintenant();
}

/** Démonstration : quitte le personnage et oublie tout, puisque rien n'y est vrai. */
export async function quitterPersonnage() {
  const depots = (vue.compte?.entreprises ?? []).map(({ id }) => ({ id, depot: stockage.depot(id) }));
  for (const { id, depot } of depots) await api.retirerAppareil(id, (await depot.etat(debutDuJour())).appareilId).catch(() => undefined);
  await api.deconnecter().catch(() => undefined);
  for (const { depot } of depots) await depot.deconnecter(true);
  garder(null, null, []);
  oublierEnseigne();
  changer({ etat: null, verrouille: false, sessionFinie: false, enLigne: null, retour: false, securite: null, aTerminer: false });
  location.hash = "";
}

export async function quitter() {
  await synchroMaintenant();
  const depots = [...vue.compte!.entreprises, ...vue.orphelines].map(({ id, nom }) => ({ id, nom, depot: stockage.depot(id) }));
  for (const { nom, depot } of depots) {
    if ((await depot.enAttente()) > 0)
      throw new Error(`Des opérations de ${nom} attendent encore. Retrouvez Internet avant de vous déconnecter.`);
  }
  for (const { id, depot } of depots) await api.retirerAppareil(id, (await depot.etat(debutDuJour())).appareilId);
  await api.deconnecter();
  for (const { depot } of depots) await depot.deconnecter();
  garder(null, null, []);
  changer({ etat: null, verrouille: false, enLigne: null, retour: false, securite: null, aTerminer: false });
  location.hash = "";
}
