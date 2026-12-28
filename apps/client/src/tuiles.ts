import type { Module } from "@fiessou/noyau";

/** Deux rangées sur ordinateur, quatre sur téléphone. */
export const TUILES = 8;

/** Avant tout choix, ce que chaque métier ouvre d'ordinaire, du plus attendu au moins attendu. */
const DEPART = [
  "courses", "livraisons", "locations", "chauffeurs", "salle", "cuisine", "mobile", "lots",
  "factures", "vendre", "caisse", "demandes", "clients", "personnel", "projets", "messagerie",
  "visiteurs", "taches", "planning", "presences", "conges", "articles", "comptes", "paie", "contacts",
];

/** Les tuiles de cette personne, dans son ordre. Un module qu'elle n'a plus disparaît de lui-même. */
export function choisir(choix: readonly string[] | null, modules: readonly Module[]): Module[] {
  const garder = (cles: readonly string[]) => [...new Set(cles)].flatMap((cle) => modules.find((m) => m.cle === cle) ?? []);
  const voulus = garder(choix ?? []);
  return (voulus.length > 0 ? voulus : garder([...DEPART, ...modules.map((m) => m.cle)])).slice(0, TUILES);
}

/** Le choix reste sur l'appareil : le téléphone et l'ordinateur ne servent pas aux mêmes gestes. */
const cleDe = (entrepriseId: string, compteId: string) => `fiessou-tuiles-${entrepriseId}-${compteId}`;

export function lireTuiles(entrepriseId: string, compteId: string): string[] | null {
  try {
    const lu: unknown = JSON.parse(localStorage.getItem(cleDe(entrepriseId, compteId)) ?? "null");
    return Array.isArray(lu) ? lu.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
}

export function garderTuiles(entrepriseId: string, compteId: string, choix: string[] | null) {
  if (choix) localStorage.setItem(cleDe(entrepriseId, compteId), JSON.stringify(choix));
  else localStorage.removeItem(cleDe(entrepriseId, compteId));
}
