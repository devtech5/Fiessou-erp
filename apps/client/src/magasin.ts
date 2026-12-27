import { useSyncExternalStore } from "react";

import { synchroniser, type Compte, type Corps, type Etat, type Reglages, type TypeOperation } from "@fiessou/noyau";

import { api, HorsLigne, SessionFinie } from "./api.ts";
import { ouvrirStockage, type DepotDistant, type Stockage } from "./depot.ts";

export interface Vue {
  phase: "ouverture" | "autre-onglet" | "impossible" | "pret";
  compte: Compte | null;
  /** Activité ouverte à l'écran. */
  courante: string | null;
  etat: Etat | null;
  /** Mesuré par de vraies réponses du serveur, pas par l'icône réseau de l'appareil. */
  enLigne: boolean | null;
  retour: boolean;
  enCours: boolean;
  sessionFinie: boolean;
  erreur: string | null;
}

let vue: Vue = {
  phase: "ouverture",
  compte: null,
  courante: null,
  etat: null,
  enLigne: null,
  retour: false,
  enCours: false,
  sessionFinie: false,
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
const garder = (compte: Compte | null, courante: string | null) => {
  if (compte) localStorage.setItem(CLE, JSON.stringify({ compte, courante }));
  else localStorage.removeItem(CLE);
  changer({ compte, courante });
};

const RYTHME = 15_000;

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
    const garde = JSON.parse(localStorage.getItem(CLE) ?? "null") as { compte: Compte; courante: string | null } | null;
    if (garde) garder(garde.compte, garde.courante);
    await rafraichir();
  } catch (erreur) {
    console.error(erreur);
    return changer({ phase: "impossible" });
  }
  changer({ phase: "pret" });
  // Demande au navigateur de ne pas effacer la base pour gagner de la place.
  void navigator.storage?.persist?.();
  if (vue.compte) void actualiserCompte().catch(() => undefined);
  void synchroMaintenant();
  setInterval(() => document.visibilityState === "visible" && void synchroMaintenant(), RYTHME);
  addEventListener("online", () => void synchroMaintenant());
  addEventListener("offline", () => vue.compte && changer({ enLigne: false, retour: false }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void rafraichir();
    void synchroMaintenant();
  });
}

function nomAppareil() {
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
  if (!vue.compte || vue.sessionFinie || vue.compte.entreprises.length === 0) return;
  changer({ enCours: true });
  try {
    for (const { id } of vue.compte.entreprises) await synchroniser(stockage.depot(id), (envoi) => api.synchro(id, envoi));
    const retour = vue.enLigne === false;
    changer({ enLigne: true, erreur: null, ...(retour ? { retour } : {}) });
    if (retour) setTimeout(() => changer({ retour: false }), 5000);
  } catch (erreur) {
    if (erreur instanceof HorsLigne) changer({ enLigne: false, retour: false });
    else if (erreur instanceof SessionFinie) changer({ sessionFinie: true });
    else changer({ erreur: (erreur as Error).message });
  } finally {
    changer({ enCours: false });
    await rafraichir();
  }
}

/** Garde l'opération sur l'appareil, puis tente l'envoi sans faire attendre. */
export async function noter<T extends TypeOperation>(type: T, corps: Corps<T>, options?: { forcer?: boolean }): Promise<string> {
  const id = await depotCourant().ajouter(type, corps, options);
  await rafraichir();
  void synchroMaintenant();
  return id;
}

export async function noterTout(operations: Parameters<DepotDistant["ajouterTout"]>[0]) {
  await depotCourant().ajouterTout(operations);
  await rafraichir();
  void synchroMaintenant();
}

export const lireTicket = (id: string) => depotCourant().ticket(id);

/** Range le compte reçu du serveur et prépare un dépôt par activité. */
export async function recevoirCompte(compte: Compte) {
  const garde = vue.compte;
  if (garde && garde.id !== compte.id) {
    // Un autre compte sur le même appareil : on ne jette jamais des ventes non envoyées.
    for (const e of garde.entreprises) {
      if ((await stockage.depot(e.id).enAttente()) > 0) {
        await api.deconnecter();
        throw new Error(`Cet appareil garde des ventes de ${e.nom} à envoyer. Connectez-vous d’abord avec le compte ${garde.email}.`);
      }
    }
    for (const e of garde.entreprises) await stockage.depot(e.id).deconnecter();
  }
  for (const e of compte.entreprises) {
    const depot = stockage.depot(e.id);
    await depot.definirEntreprise(e);
    await depot.nommerAppareil(nomAppareil());
  }
  const encoreLa = compte.entreprises.some((e) => e.id === vue.courante);
  garder(compte, encoreLa ? vue.courante : compte.entreprises.length === 1 ? compte.entreprises[0]!.id : null);
  changer({ sessionFinie: false });
  await rafraichir();
  void synchroMaintenant();
}

export async function actualiserCompte() {
  await recevoirCompte(await api.compte());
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

export async function quitter() {
  await synchroMaintenant();
  const depots = vue.compte!.entreprises.map((e) => ({ ...e, depot: stockage.depot(e.id) }));
  for (const { nom, depot } of depots) {
    if ((await depot.enAttente()) > 0)
      throw new Error(`Des opérations de ${nom} attendent encore. Retrouvez Internet avant de vous déconnecter.`);
  }
  for (const { id, depot } of depots) await api.retirerAppareil(id, (await depot.etat(debutDuJour())).appareilId);
  await api.deconnecter();
  for (const { depot } of depots) await depot.deconnecter();
  garder(null, null);
  changer({ etat: null, enLigne: null, retour: false });
  location.hash = "";
}
