import type { Entreprise } from "@fiessou/noyau";

import { BUREAU, GESTION, PATRON, TOUS, VENTE, type Ecran, type Ecrans } from "../ecran.ts";
import { AccueilComptable, AccueilDirection, AccueilEmploye, AccueilGardien } from "./Accueil.tsx";
import { Avances } from "./Avances.tsx";
import { Caisse } from "./Caisse.tsx";
import { Conges } from "./Conges.tsx";
import { DemandeSeule, Demandes } from "./Demandes.tsx";
import "./entreprise.css";
import { Factures, PieceSeule } from "./Factures.tsx";
import { BulletinSeul, ContratSeul, Paie } from "./Paie.tsx";
import { Presences } from "./Presences.tsx";
import { Visiteurs } from "./Visiteurs.tsx";

export const ECRANS_ENTREPRISE: Ecrans = {
  demandes: { ecran: Demandes, roles: TOUS },
  demande: { ecran: DemandeSeule, roles: TOUS, module: "demandes" },
  caisse: { ecran: Caisse, roles: BUREAU },
  avances: { ecran: Avances, roles: BUREAU },
  presences: { ecran: Presences, roles: TOUS },
  conges: { ecran: Conges, roles: TOUS },
  paie: { ecran: Paie, roles: TOUS },
  bulletin: { ecran: BulletinSeul, roles: TOUS, module: "paie" },
  contrat: { ecran: ContratSeul, roles: PATRON, module: "paie" },
  factures: { ecran: Factures, roles: VENTE },
  piece: { ecran: PieceSeule, roles: VENTE, module: "factures" },
  visiteurs: { ecran: Visiteurs, roles: [...GESTION, "gardien"] },
};

/**
 * Chacun arrive sur son travail du jour. Null : l'accueil commun, avec la
 * caisse du jour, convient mieux (un commerce, même grand, vit de ses ventes).
 */
export function accueilPour(e: Entreprise): Ecran["ecran"] | null {
  if (e.role === "comptable") return AccueilComptable;
  if (e.role === "employe") return AccueilEmploye;
  if (e.role === "gardien") return AccueilGardien;
  const sansComptoir = e.metier === "bureau" || e.metier === "medical" || e.metier === "transport";
  return e.role !== "vendeur" && sansComptoir && e.taille !== "solo" ? AccueilDirection : null;
}
