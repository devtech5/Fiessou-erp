import type { Role } from "./droits.ts";

/**
 * Les modules de base, présents dans chaque activité. Un métier (restaurant,
 * hôtel, VTC…) ajoutera les siens à cette liste et lira les mêmes fiches :
 * clients, personnel et articles ne se saisissent qu'une fois.
 */
export const MODULES = [
  { cle: "vendre", nom: "Vendre", roles: ["proprietaire", "gerant", "vendeur"] },
  { cle: "clients", nom: "Clients", roles: ["proprietaire", "gerant", "vendeur"] },
  { cle: "articles", nom: "Stock et articles", roles: ["proprietaire", "gerant"] },
  { cle: "comptes", nom: "Comptabilité", roles: ["proprietaire", "gerant"] },
  { cle: "personnel", nom: "Personnel", roles: ["proprietaire"] },
  { cle: "parametres", nom: "Paramètres", roles: ["proprietaire", "gerant", "vendeur"] },
] as const satisfies readonly { cle: string; nom: string; roles: readonly Role[] }[];
export type CleModule = (typeof MODULES)[number]["cle"];

export const modulesPour = (role: Role) => MODULES.filter((m) => (m.roles as readonly Role[]).includes(role));
