import { aTransport, BUREAUX, type Entreprise } from "@fiessou/noyau";

import { BUREAU, GESTION, PATRON, SERVICE, TOUS, VENTE, type Ecran, type Ecrans } from "../ecran.ts";
import { AccueilChauffeur, AccueilTransport } from "../transport/Accueil.tsx";
import { AccueilComptable, AccueilDirection, AccueilEmploye, AccueilGardien } from "./Accueil.tsx";
import { Annuaire } from "./Annuaire.tsx";
import { Avances } from "./Avances.tsx";
import { BoiteMail } from "./BoiteMail.tsx";
import { Calculs } from "./Calculs.tsx";
import { Caisse } from "./Caisse.tsx";
import { Conges } from "./Conges.tsx";
import { Demarrage } from "./Demarrage.tsx";
import { DemandeSeule, Demandes } from "./Demandes.tsx";
import "./entreprise.css";
import { Factures, PieceSeule, Ventes } from "./Factures.tsx";
import { Fichiers } from "./Fichiers.tsx";
import { Messagerie } from "./Messagerie.tsx";
import { MessagesGroupes } from "./MessagesGroupes.tsx";
import { BulletinSeul, ContratSeul, Paie } from "./Paie.tsx";
import { Donnees, Guide, Journal, Rapports } from "./Pilotage.tsx";
import { Planning } from "./Planning.tsx";
import { Presences } from "./Presences.tsx";
import { ecranRegistre, MODULES_REGISTRES } from "./Registre.tsx";
import { Visiteurs } from "./Visiteurs.tsx";

export const ECRANS_ENTREPRISE: Ecrans = {
  // Le module dit déjà qui l'ouvre ; l'écran le vérifie avant d'afficher.
  ...Object.fromEntries(MODULES_REGISTRES.map((m) => [m, { ecran: ecranRegistre(m), roles: TOUS }])),
  fichiers: { ecran: Fichiers, roles: BUREAU },
  messagerie: { ecran: Messagerie, roles: TOUS },
  messages_groupes: { ecran: MessagesGroupes, roles: VENTE },
  boite_mail: { ecran: BoiteMail, roles: TOUS },
  demarrage: { ecran: Demarrage, roles: GESTION },
  planning: { ecran: Planning, roles: TOUS },
  calculs: { ecran: Calculs, roles: TOUS },
  guide: { ecran: Guide, roles: TOUS },
  rapports: { ecran: Rapports, roles: BUREAU },
  journal: { ecran: Journal, roles: GESTION },
  donnees: { ecran: Donnees, roles: PATRON },
  demandes: { ecran: Demandes, roles: TOUS },
  demande: { ecran: DemandeSeule, roles: TOUS, module: "demandes" },
  caisse: { ecran: Caisse, roles: BUREAU },
  avances: { ecran: Avances, roles: BUREAU },
  presences: { ecran: Presences, roles: TOUS },
  conges: { ecran: Conges, roles: TOUS },
  paie: { ecran: Paie, roles: TOUS },
  bulletin: { ecran: BulletinSeul, roles: TOUS, module: "paie" },
  contrat: { ecran: ContratSeul, roles: PATRON, module: "paie" },
  ventes: { ecran: Ventes, roles: VENTE },
  factures: { ecran: Factures, roles: VENTE },
  piece: { ecran: PieceSeule, roles: VENTE, module: "factures" },
  annuaire: { ecran: Annuaire, roles: SERVICE },
  visiteurs: { ecran: Visiteurs, roles: [...GESTION, "gardien"] },
};

/**
 * Chacun arrive sur son travail du jour. Null : l'accueil commun, avec la
 * caisse du jour, convient mieux (un commerce, même grand, vit de ses ventes).
 */
export function accueilPour(e: Entreprise): Ecran["ecran"] | null {
  if (aTransport(e) && e.role === "employe") return AccueilChauffeur;
  if (aTransport(e) && e.role !== "comptable" && e.role !== "gardien") return AccueilTransport;
  if (e.role === "comptable") return AccueilComptable;
  if (e.role === "employe") return AccueilEmploye;
  if (e.role === "gardien") return AccueilGardien;
  const sansComptoir = BUREAUX.includes(e.metier) || e.metier === "medical";
  return e.role !== "vendeur" && sansComptoir && e.taille !== "solo" ? AccueilDirection : null;
}
