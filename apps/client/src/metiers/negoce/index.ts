import { modulesPour, type Role } from "@fiessou/noyau";

import { BUREAU, GESTION, VENTE, type Ecran, type Ecrans } from "../ecran.ts";
import { PasOuvert } from "../entreprise/commun.tsx";
import { Cloture } from "./Cloture.tsx";
import { Commercial } from "./Commissions.tsx";
import { Creances } from "./Creances.tsx";
import { Depots } from "./Depots.tsx";
import { Ecritures } from "./Ecritures.tsx";
import { Lots } from "./Lots.tsx";
import { Revient } from "./Revient.tsx";

/** Une adresse tapée à la main n'ouvre pas un module que la formule n'a pas. */
const si = (cle: string, ecran: Ecran["ecran"], roles: Role[]): Ecrans => ({
  [cle]: { ecran: (p) => (modulesPour(p.etat.entreprise!).some((m) => m.cle === cle) ? ecran(p) : PasOuvert()), roles },
});

/** Achat, stock et vente d'un négociant, repris de Holy Suite. */
export const ECRANS_NEGOCE: Ecrans = {
  ...si("lots", Lots, GESTION),
  ...si("depots", Depots, GESTION),
  ...si("revient", Revient, GESTION),
  ...si("cloture", Cloture, VENTE),
  ...si("creances", Creances, BUREAU),
  ...si("ecritures", Ecritures, BUREAU),
  ...si("commercial", Commercial, BUREAU),
};
