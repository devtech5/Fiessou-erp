import type { ReactNode } from "react";

import type { Role } from "@fiessou/noyau";

import type { PropsEcran } from "../outils.tsx";

export const TOUS: Role[] = ["proprietaire", "gerant", "vendeur"];
export const GESTION: Role[] = ["proprietaire", "gerant"];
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
