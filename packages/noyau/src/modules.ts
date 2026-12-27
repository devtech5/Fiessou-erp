import type { Role } from "./droits.ts";
import { avecDemandes, grandeEntreprise } from "./metiers/entreprise.ts";
import type { Entreprise } from "./profil.ts";

const SERVICE: readonly Role[] = ["proprietaire", "gerant", "vendeur"];
const GESTION: readonly Role[] = ["proprietaire", "gerant"];
const BUREAU: readonly Role[] = [...GESTION, "comptable"];
const VENTE: readonly Role[] = [...BUREAU, "vendeur"];
const TOUS: readonly Role[] = [...VENTE, "employe", "gardien"];

export interface Module {
  cle: string;
  nom: string;
  roles: readonly Role[];
  /** Module d'un métier : pour quelles activités il s'affiche. Sans cela, il est dans toutes. */
  pour?: (e: Entreprise) => boolean;
}

/** L'hôtel comprend un restaurant. */
export const aRestaurant = (e: Pick<Entreprise, "metier">) => e.metier === "restaurant" || e.metier === "hotel";

/**
 * Les modules d'un métier d'abord, puis ceux de base, présents partout. Tous
 * lisent les mêmes fiches : clients, personnel et articles ne se saisissent
 * qu'une fois. Le premier de la liste est le grand bouton de l'accueil.
 */
export const MODULES: readonly Module[] = [
  { cle: "salle", nom: "La salle", roles: SERVICE, pour: aRestaurant },
  { cle: "cuisine", nom: "Cuisine et bar", roles: SERVICE, pour: aRestaurant },
  { cle: "reservations", nom: "Réservations", roles: SERVICE, pour: aRestaurant },
  { cle: "carte", nom: "Le menu", roles: SERVICE, pour: aRestaurant },
  { cle: "vendre", nom: "Vendre", roles: VENTE },
  { cle: "demandes", nom: "Demandes d’argent", roles: TOUS, pour: avecDemandes },
  { cle: "caisse", nom: "Caisse et banque", roles: BUREAU, pour: avecDemandes },
  { cle: "avances", nom: "Avances au personnel", roles: BUREAU, pour: avecDemandes },
  { cle: "visiteurs", nom: "Visiteurs", roles: [...GESTION, "gardien"], pour: grandeEntreprise },
  { cle: "clients", nom: "Clients", roles: VENTE },
  { cle: "articles", nom: "Stock et articles", roles: GESTION },
  { cle: "comptes", nom: "Comptabilité", roles: BUREAU },
  { cle: "personnel", nom: "Personnel", roles: ["proprietaire"] },
  { cle: "parametres", nom: "Paramètres", roles: TOUS },
];

export const modulesPour = (e: Entreprise) => MODULES.filter((m) => m.roles.includes(e.role) && (m.pour?.(e) ?? true));
