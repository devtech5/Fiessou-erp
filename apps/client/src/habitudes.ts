import type { Module } from "@fiessou/noyau";

/** Les derniers modules ouverts sur cet appareil. Leurs noms seulement, jamais ce qu'on y a fait. */
const RETENUS = 60;
const MONTRES = 5;
const cleDe = (entrepriseId: string, compteId: string) => `fiessou-habitudes-${entrepriseId}-${compteId}`;
const lire = (cle: string): string[] => {
  try {
    const lu: unknown = JSON.parse(localStorage.getItem(cle) ?? "[]");
    return Array.isArray(lu) ? lu.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export function noterOuverture(entrepriseId: string, compteId: string, module: string) {
  const cle = cleDe(entrepriseId, compteId);
  localStorage.setItem(cle, JSON.stringify([module, ...lire(cle)].slice(0, RETENUS)));
}

/** Avant la première habitude, ce que chaque métier ouvre d'ordinaire. */
const DEPART = ["courses", "salle", "mobile", "caisse", "factures", "vendre", "projets", "personnel", "planning", "taches", "demandes", "presences"];

/** Les plus ouverts d'abord, complétés par le choix de départ. */
export function classer(ouverts: readonly string[], modules: readonly Module[]): Module[] {
  const compte = new Map<string, number>();
  for (const cle of ouverts) compte.set(cle, (compte.get(cle) ?? 0) + 1);
  const ordre = [...compte].sort((a, b) => b[1] - a[1]).map(([cle]) => cle);
  return [...new Set([...ordre, ...DEPART, ...modules.map((m) => m.cle)])]
    // Les réglages ne sont pas un travail de tous les jours.
    .flatMap((cle) => (cle === "parametres" ? [] : (modules.find((m) => m.cle === cle) ?? [])))
    .slice(0, MONTRES);
}

export const habitudes = (entrepriseId: string, compteId: string, modules: readonly Module[]) =>
  classer(lire(cleDe(entrepriseId, compteId)), modules);
