import type { Role } from "./droits.ts";
import { avecDemandes, grandeEntreprise } from "./metiers/entreprise.ts";
import { avecFactures } from "./metiers/factures.ts";
import { TAILLES, type Entreprise, type Taille } from "./profil.ts";

const SERVICE: readonly Role[] = ["proprietaire", "gerant", "vendeur"];
const GESTION: readonly Role[] = ["proprietaire", "gerant"];
const BUREAU: readonly Role[] = [...GESTION, "comptable"];
const VENTE: readonly Role[] = [...BUREAU, "vendeur"];
const TOUS: readonly Role[] = [...VENTE, "employe", "gardien"];

/** L'ordre des groupes dans le menu, quand il y a assez de modules pour les ranger. */
export const GROUPES = [
  "Restaurant",
  "Commerce",
  "Terrain",
  "Actifs",
  "Ressources humaines",
  "Finance",
  "Équipe",
  "Archives",
  "Sécurité",
  "Administration",
] as const;
export type Groupe = (typeof GROUPES)[number];

export interface Module {
  cle: string;
  /** Le terme du métier, court : celui qu'on lit sur les documents d'une entreprise. */
  nom: string;
  /** Ce terme expliqué en une phrase, pour qui le découvre. */
  definition: string;
  groupe: Groupe;
  roles: readonly Role[];
  /** La plus petite formule qui l'ouvre. Sans cela, toutes l'ouvrent. */
  formule?: Taille;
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
  {
    cle: "salle",
    nom: "Salle",
    definition: "Le plan de vos tables : qui est installé, qui attend son plat, qui doit régler.",
    groupe: "Restaurant",
    roles: SERVICE,
    pour: aRestaurant,
  },
  {
    cle: "cuisine",
    nom: "Cuisine et bar",
    definition: "Les bons de commande à préparer. Un bon est la liste de plats envoyée par la salle.",
    groupe: "Restaurant",
    roles: SERVICE,
    pour: aRestaurant,
  },
  {
    cle: "reservations",
    nom: "Réservations",
    definition: "Les tables retenues à l’avance. Un couvert, c’est une personne à table.",
    groupe: "Restaurant",
    roles: SERVICE,
    pour: aRestaurant,
  },
  {
    cle: "carte",
    nom: "Menu",
    definition: "Vos plats et boissons, avec leur photo et leur prix.",
    groupe: "Restaurant",
    roles: SERVICE,
    pour: aRestaurant,
  },
  {
    cle: "vendre",
    nom: "Point de vente",
    definition: "Enregistrer une vente et son règlement. La recette est l’argent des ventes, avant les dépenses.",
    groupe: "Commerce",
    roles: VENTE,
  },
  {
    cle: "factures",
    nom: "Devis et factures",
    definition: "Le devis propose un prix, la facture le réclame. Un avoir annule une facture émise.",
    groupe: "Commerce",
    roles: VENTE,
    pour: avecFactures,
  },
  {
    cle: "clients",
    nom: "Clients",
    definition: "Vos clients et leurs créances. Une créance est une somme qu’un client vous doit encore.",
    groupe: "Commerce",
    roles: VENTE,
  },
  {
    cle: "articles",
    nom: "Stock",
    definition: "Vos articles et leurs quantités. L’inventaire consiste à compter ce que vous avez vraiment.",
    groupe: "Commerce",
    roles: GESTION,
  },
  {
    cle: "demandes",
    nom: "Bon de caisse",
    definition: "Le document qui autorise une sortie d’argent : demandé, approuvé par la direction, puis décaissé.",
    groupe: "Finance",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "caisse",
    nom: "Trésorerie",
    definition: "L’argent disponible maintenant : en caisse, à la banque et sur mobile money.",
    groupe: "Finance",
    roles: BUREAU,
    pour: avecDemandes,
  },
  {
    cle: "comptes",
    nom: "Comptabilité",
    definition: "Vos recettes et vos dépenses. Le solde est ce qui reste quand on retire les dépenses.",
    groupe: "Finance",
    roles: BUREAU,
  },
  {
    cle: "presences",
    nom: "Présences",
    definition: "Les arrivées et les départs de chacun, les retards et le registre du mois.",
    groupe: "Ressources humaines",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "conges",
    nom: "Congés et permissions",
    definition: "Les absences demandées puis accordées, et le solde de congés de chacun.",
    groupe: "Ressources humaines",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "paie",
    nom: "Paie",
    definition: "Les contrats et les bulletins. Le net est ce qui est versé, une fois les cotisations et l’impôt retirés.",
    groupe: "Ressources humaines",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "avances",
    nom: "Avances au personnel",
    definition: "Une part de salaire versée avant la paie, puis retenue sur les salaires suivants.",
    groupe: "Ressources humaines",
    roles: BUREAU,
    pour: avecDemandes,
  },
  {
    cle: "personnel",
    nom: "Personnel",
    definition: "La fiche de chaque collaborateur : poste, service, accès et salaire.",
    groupe: "Ressources humaines",
    roles: ["proprietaire"],
  },
  {
    cle: "visiteurs",
    nom: "Visiteurs",
    definition: "Le registre des personnes qui entrent et qui sortent.",
    groupe: "Sécurité",
    roles: [...GESTION, "gardien"],
    pour: grandeEntreprise,
  },
  {
    cle: "parametres",
    nom: "Paramètres",
    definition: "Votre activité, votre identité visuelle, vos appareils et votre compte.",
    groupe: "Administration",
    roles: TOUS,
  },
];

const FORMULES = Object.keys(TAILLES) as Taille[];

/** Ce que cette personne voit ici : selon son rôle, le métier et la formule de l'entreprise. */
export const modulesPour = (e: Entreprise) =>
  MODULES.filter(
    (m) => m.roles.includes(e.role) && FORMULES.indexOf(e.taille) >= FORMULES.indexOf(m.formule ?? "solo") && (m.pour?.(e) ?? true),
  );

/** Peu de modules : une seule liste, sans titre. Une formule complète : une liste par groupe. */
export function parGroupe(modules: readonly Module[]): { groupe: Groupe | null; modules: Module[] }[] {
  if (modules.length <= 12) return [{ groupe: null, modules: [...modules] }];
  return GROUPES.map((groupe) => ({ groupe, modules: modules.filter((m) => m.groupe === groupe) })).filter((g) => g.modules.length > 0);
}
