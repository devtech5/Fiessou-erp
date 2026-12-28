import type { Role } from "./droits.ts";
import { avecDemandes, BUREAUX, grandeEntreprise } from "./metiers/entreprise.ts";
import { avecCloture } from "./metiers/cloture.ts";
import { avecFactures } from "./metiers/factures.ts";
import { avecMobile } from "./metiers/mobile.ts";
import { avecLots, avecNegoce } from "./metiers/stock.ts";
import { TAILLES, type Entreprise, type Metier, type Taille } from "./profil.ts";

const SERVICE: readonly Role[] = ["proprietaire", "gerant", "vendeur"];
const GESTION: readonly Role[] = ["proprietaire", "gerant"];
const BUREAU: readonly Role[] = [...GESTION, "comptable"];
const VENTE: readonly Role[] = [...BUREAU, "vendeur"];
const TOUS_SAUF_GARDIEN: readonly Role[] = [...VENTE, "employe"];
const TOUS: readonly Role[] = [...VENTE, "employe", "gardien"];

/** L'ordre des groupes dans le menu, quand il y a assez de modules pour les ranger. */
export const GROUPES = [
  "Pilotage",
  "Restaurant",
  "Mobile money",
  "Transport",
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
  /** Ce qu'il reste à ouvrir auprès d'un prestataire pour que tout fonctionne. */
  exige?: string;
}

/** L'hôtel comprend un restaurant. */
export const aRestaurant = (e: Pick<Entreprise, "metier">) => e.metier === "restaurant" || e.metier === "hotel";

export const aTransport = (e: Pick<Entreprise, "metier">) => e.metier === "transport";

/** Dès la formule Équipe pour ces activités ; pour toutes à la formule Entreprise. */
const des =
  (...metiers: Metier[]) =>
  (e: Entreprise) =>
    e.taille === "entreprise" || (e.taille === "equipe" && metiers.includes(e.metier));
/** Une boutique ou un restaurant, même grand, ne mène ni chantier ni mission. */
const MENE: readonly Metier[] = [...BUREAUX, "medical", "transport"];
const surTerrain =
  (...metiers: Metier[]) =>
  (e: Entreprise) =>
    MENE.includes(e.metier) && des(...metiers)(e);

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
    cle: "mobile",
    nom: "Guichet",
    definition: "Les dépôts, retraits et paiements de vos clients. L’agent est la personne qui les fait au comptoir.",
    groupe: "Mobile money",
    roles: VENTE,
    pour: avecMobile,
  },
  {
    cle: "reseaux",
    nom: "Réseaux",
    definition: "Vos soldes chez Wave, Orange, MTN et Moov. Une UV, ou unité de valeur, est un franc sur votre compte d’agent.",
    groupe: "Mobile money",
    roles: BUREAU,
    pour: avecMobile,
  },
  {
    cle: "point",
    nom: "Point d’activité",
    definition: "Ce que chaque agent et chaque réseau ont fait sur une période. Le volume est le total des transactions, pas votre gain.",
    groupe: "Mobile money",
    roles: BUREAU,
    pour: avecMobile,
  },
  {
    cle: "courses",
    nom: "Courses",
    definition: "Le transport d’un client avec chauffeur, d’un point à un autre. Affecter une course, c’est désigner son chauffeur.",
    groupe: "Transport",
    roles: TOUS_SAUF_GARDIEN,
    pour: aTransport,
  },
  {
    cle: "livraisons",
    nom: "Livraisons",
    definition: "Un colis pris chez l’expéditeur et remis au destinataire. La preuve de remise est la photo ou la signature à l’arrivée.",
    groupe: "Transport",
    roles: TOUS_SAUF_GARDIEN,
    pour: aTransport,
  },
  {
    cle: "locations",
    nom: "Location de véhicules",
    definition: "Un véhicule confié au client pour quelques jours. La caution est une somme gardée jusqu’au retour, puis rendue.",
    groupe: "Transport",
    roles: VENTE,
    pour: aTransport,
  },
  {
    cle: "chauffeurs",
    nom: "Chauffeurs et livreurs",
    definition: "Qui conduit, avec quel véhicule, et qui est disponible maintenant. Le permis est surveillé 30 jours avant sa fin.",
    groupe: "Transport",
    roles: VENTE,
    pour: aTransport,
  },
  {
    cle: "tarifs",
    nom: "Tarifs",
    definition: "Le forfait est un prix fixe pour un trajet. La majoration augmente le prix à certaines heures ou certains jours.",
    groupe: "Transport",
    roles: VENTE,
    pour: aTransport,
  },
  {
    cle: "vendre",
    nom: "Point de vente",
    definition: "Enregistrer une vente et son règlement. La recette est l’argent des ventes, avant les dépenses.",
    groupe: "Commerce",
    roles: VENTE,
  },
  {
    cle: "ventes",
    nom: "Ventes",
    definition: "Vos devis, de la proposition à l’accord du client. Un devis accepté devient une facture.",
    groupe: "Commerce",
    roles: VENTE,
    // Seul, on garde devis et factures sur un même écran.
    pour: (e) => e.taille !== "solo" && avecFactures(e),
  },
  {
    cle: "factures",
    nom: "Facturation",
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
    nom: "Inventaire",
    definition: "Vos articles et leurs quantités. L’inventaire consiste à compter ce que vous avez vraiment.",
    groupe: "Commerce",
    roles: GESTION,
  },
  {
    cle: "lots",
    nom: "Lots et péremptions",
    definition: "Chaque arrivage a son numéro de lot et sa date de péremption. Le premier périmé sort en premier.",
    groupe: "Commerce",
    roles: GESTION,
    pour: avecLots,
  },
  {
    cle: "depots",
    nom: "Dépôts",
    definition: "Où se trouve la marchandise : magasin, entrepôt, dépôt-vente. Un transfert la déplace sans changer le stock total.",
    groupe: "Commerce",
    roles: GESTION,
    pour: avecNegoce,
  },
  {
    cle: "fournisseurs",
    nom: "Fournisseurs",
    definition: "Ceux à qui vous achetez, avec leurs coordonnées et leur délai de règlement.",
    groupe: "Commerce",
    roles: BUREAU,
    pour: des("construction", "distribution", "medical"),
  },
  {
    cle: "achats",
    nom: "Achats",
    definition: "Le bon de commande engage un achat, la réception fait entrer la marchandise, la facture fournisseur se règle.",
    groupe: "Commerce",
    roles: BUREAU,
    pour: des("construction", "distribution", "medical"),
  },
  {
    cle: "revient",
    nom: "Prix de revient",
    definition:
      "Ce qu’un article vous coûte vraiment, une fois ajoutés le transport, la douane et les frais. Le prix de vente s’en déduit.",
    groupe: "Commerce",
    roles: GESTION,
    pour: avecNegoce,
  },
  {
    cle: "annuaire",
    nom: "Annuaire",
    definition: "Votre page publique, où de nouveaux clients vous trouvent, et les demandes de devis qu’ils vous envoient.",
    groupe: "Commerce",
    roles: SERVICE,
  },
  {
    cle: "prospection",
    nom: "Prospection",
    definition: "Les futurs clients à visiter ou à appeler. Un prospect devient client à sa première commande.",
    groupe: "Commerce",
    roles: VENTE,
    pour: des("communication", "distribution"),
  },
  {
    cle: "affaires",
    nom: "CRM",
    definition: "Le suivi de la relation client : chaque affaire, de la découverte à la signature, et chaque échange.",
    groupe: "Commerce",
    roles: VENTE,
    pour: des("communication"),
  },
  {
    cle: "commercial",
    nom: "Commercial",
    definition: "Vos commerciaux, leur objectif et leur commission. Une commission est une part du chiffre d’affaires réalisé.",
    groupe: "Commerce",
    roles: BUREAU,
    pour: des("medical"),
  },
  {
    cle: "projets",
    nom: "Projets",
    definition: "Un travail avec un budget, une équipe et une date de fin. Chaque dépense s’y rattache.",
    groupe: "Terrain",
    roles: TOUS,
    pour: surTerrain("construction", "communication", "bureau"),
  },
  {
    cle: "calculs",
    nom: "Calculs chantier",
    definition: "Quantités de béton, d’agglos, de carrelage, pentes et escaliers. Un agglo est un bloc de ciment.",
    groupe: "Terrain",
    roles: TOUS,
    pour: (e) => e.metier === "construction",
  },
  {
    cle: "missions",
    nom: "Missions",
    definition: "Un déplacement confié à quelqu’un : destination, dates, budget et compte rendu.",
    groupe: "Terrain",
    roles: TOUS,
    pour: surTerrain("distribution"),
  },
  {
    cle: "prestataires",
    nom: "Prestataires",
    definition: "Les entreprises et artisans que vous faites travailler, et leurs prestations.",
    groupe: "Terrain",
    roles: BUREAU,
    pour: surTerrain(),
  },
  {
    cle: "intervenants",
    nom: "Intervenants",
    definition: "Les journaliers, manœuvres et tâcherons, payés par bon de paiement. Un tâcheron est payé à la tâche.",
    groupe: "Terrain",
    roles: BUREAU,
    pour: surTerrain("construction"),
  },
  {
    cle: "enquetes",
    nom: "Enquêtes",
    definition: "Vos questionnaires et les réponses recueillies sur le terrain.",
    groupe: "Terrain",
    roles: TOUS,
    pour: surTerrain(),
  },
  {
    cle: "parc_auto",
    nom: "Parc auto",
    definition: "Vos véhicules, leurs pleins et leurs échéances : assurance, visite technique, vignette.",
    groupe: "Actifs",
    roles: TOUS,
    pour: (e) => aTransport(e) || des("distribution")(e),
  },
  {
    cle: "parc_informatique",
    nom: "Parc informatique",
    definition: "Ordinateurs, téléphones et licences, avec la personne qui les utilise.",
    groupe: "Actifs",
    roles: BUREAU,
    pour: grandeEntreprise,
  },
  {
    cle: "materiels",
    nom: "Matériels",
    definition: "Engins, outillage et mobilier de l’entreprise, avec leurs entretiens. Préventif : avant la panne.",
    groupe: "Actifs",
    roles: BUREAU,
    pour: des("construction"),
  },
  {
    cle: "moyens_generaux",
    nom: "Moyens généraux",
    definition: "Les fournitures du quotidien : ce qui entre, ce qui sort et ce qu’il faut racheter.",
    groupe: "Actifs",
    roles: BUREAU,
    pour: grandeEntreprise,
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
    cle: "cloture",
    nom: "Clôture de caisse",
    definition: "Compter la caisse en fin de journée et noter l’écart. Le fond de caisse est la monnaie laissée au départ.",
    groupe: "Finance",
    roles: VENTE,
    pour: avecCloture,
  },
  {
    cle: "creances",
    nom: "Créances",
    definition: "Ce que chaque client vous doit, classé par ancienneté : c’est la balance âgée.",
    groupe: "Finance",
    roles: BUREAU,
    pour: avecNegoce,
  },
  {
    cle: "comptes",
    nom: "Comptabilité",
    definition: "Vos recettes et vos dépenses. Le solde est ce qui reste quand on retire les dépenses.",
    groupe: "Finance",
    roles: BUREAU,
  },
  {
    cle: "ecritures",
    nom: "Journaux comptables",
    definition: "Vos opérations en débit et en crédit, au plan SYSCOHADA : journaux, grand livre et balance pour le comptable.",
    groupe: "Finance",
    roles: BUREAU,
    pour: avecNegoce,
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
    cle: "taches",
    nom: "Tâches",
    definition: "Ce que chacun doit faire, pour quand, et où il en est.",
    groupe: "Ressources humaines",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "planning",
    nom: "Planning",
    definition: "L’agenda de l’équipe : réunions, rendez-vous, congés et échéances.",
    groupe: "Ressources humaines",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "perdiem",
    nom: "Perdiem",
    definition: "La somme versée par jour à une personne en mission, pour ses repas et son logement.",
    groupe: "Finance",
    roles: TOUS,
    pour: grandeEntreprise,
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
    nom: "Employés",
    definition: "La fiche de chaque collaborateur : poste, service, accès et salaire.",
    groupe: "Ressources humaines",
    roles: ["proprietaire"],
  },
  {
    cle: "contacts",
    nom: "Contacts",
    definition: "L’annuaire professionnel de l’entreprise.",
    groupe: "Équipe",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "anniversaires",
    nom: "Anniversaires",
    definition: "Les prochains anniversaires de l’équipe.",
    groupe: "Équipe",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "pv",
    nom: "Procès-verbaux",
    definition: "Le compte rendu officiel d’une réunion : ce qui a été dit et décidé.",
    groupe: "Équipe",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "reglement",
    nom: "Règlement intérieur",
    definition: "Les règles de l’entreprise, que chacun lit et accepte.",
    groupe: "Équipe",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "courrier",
    nom: "Courrier et colis",
    definition: "Le registre de ce qui arrive et de ce qui part. Imputer un courrier, c’est désigner qui le traite.",
    groupe: "Archives",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "transmissions",
    nom: "Transmissions",
    definition: "Le bordereau prouve quelles pièces ont été remises, à qui et quand.",
    groupe: "Archives",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "dossiers",
    nom: "Dossiers",
    definition: "Des dossiers partagés avec les personnes de votre choix, et vos lettres.",
    groupe: "Archives",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "contrats",
    nom: "Contrats",
    definition: "Vos contrats avec des tiers et vos charges fixes. Le préavis est le délai pour prévenir avant de partir.",
    groupe: "Administration",
    roles: BUREAU,
    pour: grandeEntreprise,
  },
  {
    cle: "marches",
    nom: "Marchés et conventions",
    definition: "Appels d’offres, conventions et consultations. Une caution garantit votre offre.",
    groupe: "Administration",
    roles: BUREAU,
    pour: surTerrain(),
  },
  {
    cle: "fichiers",
    nom: "Fichiers",
    definition: "Vos documents avec leur date d’expiration, et toutes les pièces jointes aux fiches.",
    groupe: "Archives",
    roles: BUREAU,
    pour: grandeEntreprise,
  },
  {
    cle: "archives",
    nom: "Archives",
    definition:
      "Votre coffre, que seul le propriétaire peut aussi ouvrir. Après 24 heures, une archive ne se modifie plus et ne s’efface plus.",
    groupe: "Archives",
    roles: TOUS,
    pour: grandeEntreprise,
  },
  {
    cle: "messagerie",
    nom: "Messagerie",
    definition: "Discussions entre collègues, à deux ou en groupe. Seuls les participants les lisent.",
    groupe: "Équipe",
    roles: TOUS,
    pour: avecDemandes,
  },
  {
    cle: "meeting",
    nom: "Meeting",
    definition: "Vos réunions : convocation, ordre du jour, présences et compte rendu.",
    groupe: "Équipe",
    roles: TOUS,
    pour: grandeEntreprise,
    exige:
      "La réunion en vidéo dans Fiessou demande un serveur vidéo. En attendant, collez le lien d’une réunion Google Meet, Teams ou Zoom : le bouton « Rejoindre » l’ouvre.",
  },
  {
    cle: "messages_groupes",
    nom: "Messages groupés",
    definition: "Le même message à plusieurs clients, avec le nom de chacun.",
    groupe: "Équipe",
    roles: VENTE,
    pour: des("communication", "distribution"),
    exige:
      "Pour l’instant, WhatsApp s’ouvre avec le message prêt et vous l’envoyez client par client. L’envoi automatique demande un compte WhatsApp Business au nom de l’entreprise.",
  },
  {
    cle: "boite_mail",
    nom: "Boîte mail",
    definition: "Les e-mails de votre adresse professionnelle, sans quitter Fiessou.",
    groupe: "Équipe",
    roles: TOUS,
    pour: grandeEntreprise,
    exige:
      "Il faut des adresses e-mail au nom de l’entreprise, chez Google Workspace, Infomaniak ou votre hébergeur, et l’autorisation de Fiessou à lire chaque boîte.",
  },
  {
    cle: "cameras",
    nom: "Caméras",
    definition: "Vos sites et leurs caméras. L’enregistreur est le boîtier qui garde les images.",
    groupe: "Sécurité",
    roles: GESTION,
    pour: grandeEntreprise,
    exige:
      "L’image en direct demande un serveur vidéo et un petit relais installé sur chaque site, à côté de l’enregistreur. Préparez déjà la liste des sites et des caméras.",
  },
  {
    cle: "demarrage",
    nom: "Démarrage",
    definition: "Reprendre vos clients, leurs créances, vos articles et vos fournisseurs depuis Excel.",
    groupe: "Administration",
    roles: GESTION,
    pour: des(...MENE),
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
    cle: "rapports",
    nom: "Rapports",
    definition: "Les chiffres du mois, module par module, à lire ou à exporter.",
    groupe: "Pilotage",
    roles: BUREAU,
    pour: avecDemandes,
  },
  {
    cle: "journal",
    nom: "Journal d’activité",
    definition: "Qui a fait quoi, et quand. Rien ne s’efface de ce journal.",
    groupe: "Administration",
    roles: GESTION,
    pour: grandeEntreprise,
  },
  {
    cle: "donnees",
    nom: "Données",
    definition: "Vos fiches à exporter vers Excel, registre par registre.",
    groupe: "Administration",
    roles: ["proprietaire"],
    pour: grandeEntreprise,
  },
  {
    cle: "guide",
    nom: "Guide",
    definition: "Chaque module expliqué, avec les mots du métier.",
    groupe: "Administration",
    roles: TOUS,
    pour: avecDemandes,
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
