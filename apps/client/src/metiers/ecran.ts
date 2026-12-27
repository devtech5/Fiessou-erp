import type { ReactNode } from "react";

import type { Role } from "@fiessou/noyau";

import type { PropsEcran } from "../outils.tsx";

export const GESTION: Role[] = ["proprietaire", "gerant"];
/** Qui sert les clients au comptoir ou en salle. */
export const SERVICE: Role[] = [...GESTION, "vendeur"];
/** Qui voit les comptes. */
export const BUREAU: Role[] = [...GESTION, "comptable"];
export const VENTE: Role[] = [...BUREAU, "vendeur"];
export const TOUS: Role[] = [...VENTE, "employe", "gardien"];
export const PATRON: Role[] = ["proprietaire"];

export interface Ecran {
  ecran: (p: PropsEcran) => ReactNode;
  roles: Role[];
  /** Module à éclairer dans le menu, si ce n'est pas l'écran lui-même. */
  module?: string;
  /** Prend toute la largeur sur un ordinateur. */
  large?: boolean;
}
/** L'adresse « table-abc » ouvre l'écran « table » avec « abc » en argument. */
export type Ecrans = Record<string, Ecran>;
