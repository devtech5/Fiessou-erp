import { GESTION, SERVICE, type Ecrans } from "../ecran.ts";
import { Carte } from "./Carte.tsx";
import { Commande } from "./Commande.tsx";
import { Cuisine } from "./Cuisine.tsx";
import { Plan } from "./Plan.tsx";
import { Reservations } from "./Reservations.tsx";
import { Salle } from "./Salle.tsx";

export const ECRANS_RESTAURANT: Ecrans = {
  salle: { ecran: Salle, roles: SERVICE, large: true },
  table: { ecran: Commande, roles: SERVICE, module: "salle", large: true },
  emporter: { ecran: Commande, roles: SERVICE, module: "salle", large: true },
  plan: { ecran: Plan, roles: GESTION, module: "salle", large: true },
  cuisine: { ecran: Cuisine, roles: SERVICE, large: true },
  reservations: { ecran: Reservations, roles: SERVICE },
  carte: { ecran: Carte, roles: SERVICE, large: true },
};
