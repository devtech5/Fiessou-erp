import { BUREAU, VENTE, type Ecrans } from "../ecran.ts";
import { Guichet } from "./Guichet.tsx";
import { Point } from "./Point.tsx";
import { Reseaux } from "./Reseaux.tsx";

export const ECRANS_MOBILE: Ecrans = {
  mobile: { ecran: Guichet, roles: VENTE },
  reseaux: { ecran: Reseaux, roles: BUREAU },
  point: { ecran: Point, roles: BUREAU },
};
