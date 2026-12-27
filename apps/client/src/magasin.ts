import { useSyncExternalStore } from "react";

import { synchroniser, type Corps, type Etat, type Profil, type TypeOperation } from "@fiessou/noyau";

import { api, HorsLigne, SessionFinie } from "./api.ts";
import { ouvrirDepot, type DepotDistant } from "./depot.ts";

export interface Vue {
  phase: "ouverture" | "autre-onglet" | "impossible" | "pret";
  etat: Etat | null;
  /** Mesuré par de vraies réponses du serveur, pas par l'icône réseau de l'appareil. */
  enLigne: boolean | null;
  retour: boolean;
  enCours: boolean;
  sessionFinie: boolean;
  erreur: string | null;
}

let vue: Vue = { phase: "ouverture", etat: null, enLigne: null, retour: false, enCours: false, sessionFinie: false, erreur: null };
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

let depot: DepotDistant;
const RYTHME = 15_000;

const debutDuJour = () => new Date().setHours(0, 0, 0, 0);
async function rafraichir() {
  changer({ etat: await depot.etat(debutDuJour()) });
}

export async function demarrer() {
  // Un seul onglet ouvre la base. Un second attend que le premier se ferme.
  await new Promise<void>((pris) => {
    void navigator.locks.request("fiessou", { ifAvailable: true }, (verrou) => {
      if (verrou) return pris(), new Promise(() => undefined);
      changer({ phase: "autre-onglet" });
      void navigator.locks.request("fiessou", () => (pris(), new Promise(() => undefined)));
    });
  });
  try {
    changer({ phase: "ouverture" });
    depot = ouvrirDepot();
    await depot.nommerAppareil(nomAppareil());
    await rafraichir();
  } catch (erreur) {
    console.error(erreur);
    return changer({ phase: "impossible" });
  }
  changer({ phase: "pret" });
  // Demande au navigateur de ne pas effacer la base pour gagner de la place.
  void navigator.storage?.persist?.();
  void synchroMaintenant();
  setInterval(() => document.visibilityState === "visible" && void synchroMaintenant(), RYTHME);
  addEventListener("online", () => void synchroMaintenant());
  addEventListener("offline", () => vue.etat?.profil && changer({ enLigne: false, retour: false }));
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

async function uneSynchro() {
  if (!vue.etat?.profil?.entreprise || vue.sessionFinie) return;
  changer({ enCours: true });
  try {
    await synchroniser(depot, api.synchro);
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
export async function noter<T extends TypeOperation>(type: T, corps: Corps<T>, options?: { forcer?: boolean }) {
  await depot.ajouter(type, corps, options);
  await rafraichir();
  void synchroMaintenant();
}

export async function entrer(profil: Profil) {
  await depot.definirProfil(profil);
  changer({ sessionFinie: false });
  await rafraichir();
  void synchroMaintenant();
}

export async function changerReglage(depassement: "bloquer" | "avertir") {
  await entrer(await api.regler(depassement));
}

export async function retirer(id: string) {
  await api.retirerAppareil(id);
  await synchroMaintenant();
}

export async function quitter() {
  await synchroMaintenant();
  if (vue.etat!.attente > 0) throw new Error("Il reste des opérations à envoyer. Retrouvez Internet avant de vous déconnecter.");
  await api.retirerAppareil(vue.etat!.appareilId);
  await api.deconnecter();
  await depot.deconnecter();
  location.hash = "";
  await rafraichir();
}
