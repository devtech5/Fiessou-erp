import { JOURS_DE_GRACE, RAPPELS } from "@fiessou/noyau";

import type { DESSINS } from "./dessins.ts";
import type { Trait } from "./traits.tsx";

export interface Secteur {
  cle: keyof typeof DESSINS;
  nom: string;
  icone: Trait;
  couleur: string;
  /** Le mot qui passe dans le grand titre. */
  mot: string;
  accroche: string;
  texte: string;
  points: string[];
  /** Un exemple inventé, annoncé comme tel en bas de page. */
  exemple: {
    enseigne: string;
    chiffres: [valeur: string, nom: string][];
    suivi: [quoi: string, detail: string, etat: string][];
    signal: string;
  };
}

export const SECTEURS: Secteur[] = [
  {
    cle: "resto",
    nom: "Restaurant et maquis",
    icone: "plat",
    couleur: "#ff8674",
    mot: "maquis.",
    accroche: "De la table à la cuisine, tout suit.",
    texte: "Dessinez votre salle, montrez votre menu en photos, envoyez les bons en cuisine et encaissez la bonne table.",
    points: ["Plan de salle et réservations", "Bons de cuisine et de bar", "Menu avec photos et prix", "Caisse et clients"],
    exemple: {
      enseigne: "Chez Awa",
      chiffres: [
        ["148 500 F", "Recette du jour"],
        ["7", "Tables installées"],
        ["3", "Bons en cuisine"],
      ],
      suivi: [
        ["Table 4", "2 attiéké poisson", "En préparation"],
        ["Table 7", "3 bissap", "Servi"],
        ["Table 2", "6 couverts à 20 h", "Réservée"],
      ],
      signal: "Nouveau bon",
    },
  },
  {
    cle: "boutique",
    nom: "Boutique et magasin",
    icone: "sac",
    couleur: "#f08fd0",
    mot: "boutique.",
    accroche: "Chaque vente met le stock à jour.",
    texte: "Vendez en quelques gestes, suivez ce qui reste en rayon et ce que vos clients vous doivent encore.",
    points: ["Point de vente et ticket", "Stock et inventaire", "Clients et créances", "Espèces, mobile money ou crédit"],
    exemple: {
      enseigne: "Awa Chaussures",
      chiffres: [
        ["86 000 F", "Recette du jour"],
        ["14", "Ventes"],
        ["2", "Stocks bas"],
      ],
      suivi: [
        ["Baskets, pointure 42", "Il en reste 2", "Stock bas"],
        ["Vente au comptoir", "26 500 F", "Payée"],
        ["Mariam K.", "15 000 F", "À recevoir"],
      ],
      signal: "Vente enregistrée",
    },
  },
  {
    cle: "hotel",
    nom: "Hôtel et résidence",
    icone: "lit",
    couleur: "#ffb35c",
    mot: "hôtel.",
    accroche: "Le restaurant de votre hôtel, bien tenu.",
    texte: "Réservations de tables, salle, cuisine et caisse du restaurant, avec les comptes de l’établissement.",
    points: ["Tables et réservations du restaurant", "Cuisine et bar", "Équipe et accès par poste", "Recettes et dépenses"],
    exemple: {
      enseigne: "Résidence Akwaba",
      chiffres: [
        ["212 000 F", "Recette du restaurant"],
        ["12", "Couverts à midi"],
        ["5", "Tables installées"],
      ],
      suivi: [
        ["Table 12", "4 couverts à 13 h", "Réservée"],
        ["Terrasse", "2 poissons braisés", "En préparation"],
        ["Bar", "4 jus de bissap", "Servi"],
      ],
      signal: "Nouvelle réservation",
    },
  },
  {
    cle: "transport",
    nom: "Transport, VTC et livraison",
    icone: "auto",
    couleur: "#7cc4ff",
    mot: "transport.",
    accroche: "Courses, colis et véhicules au même endroit.",
    texte: "Attribuez les courses, suivez les colis jusqu’à la remise et ne laissez plus passer une assurance.",
    points: [
      "Courses et chauffeurs",
      "Livraisons avec photo ou signature",
      "Location de véhicules et cautions",
      "Assurance, visite et entretien",
    ],
    exemple: {
      enseigne: "Éburnie Courses",
      chiffres: [
        ["94 000 F", "Recette du jour"],
        ["8", "Courses"],
        ["2", "Colis en route"],
      ],
      suivi: [
        ["Plateau, aéroport", "14 h 30", "Attribuée"],
        ["Colis pour Cocody", "Moto", "En route"],
        ["Berline", "Assurance dans 10 jours", "À renouveler"],
      ],
      signal: "Nouvelle course",
    },
  },
  {
    cle: "mobile",
    nom: "Point mobile money",
    icone: "tel",
    couleur: "#ffd84d",
    mot: "guichet.",
    accroche: "Tous vos réseaux, un seul point.",
    texte: "Notez dépôts, retraits et paiements, et voyez d’un coup d’œil quel solde est à recharger.",
    points: ["Dépôts, retraits et paiements", "Soldes Wave, Orange, MTN et Moov", "Point d’activité par agent", "Alerte de solde bas"],
    exemple: {
      enseigne: "Point Lumière",
      chiffres: [
        ["1 240 000 F", "Volume du jour"],
        ["38", "Opérations"],
        ["4", "Réseaux"],
      ],
      suivi: [
        ["Dépôt Wave", "25 000 F", "Fait"],
        ["Retrait Orange", "60 000 F", "Fait"],
        ["Solde Moov", "45 000 F", "À recharger"],
      ],
      signal: "Opération notée",
    },
  },
  {
    cle: "medical",
    nom: "Matériel médical",
    icone: "croix",
    couleur: "#5fe0a8",
    mot: "dépôt.",
    accroche: "Chaque lot a sa date, rien ne se perd.",
    texte: "Suivez les lots et leurs péremptions, faites vos devis et relancez les factures qui attendent.",
    points: ["Lots et péremptions", "Le premier périmé sort en premier", "Devis et factures", "Créances à recouvrer"],
    exemple: {
      enseigne: "Médi Lagune",
      chiffres: [
        ["365 000 F", "Recette du jour"],
        ["1", "Lot à écouler"],
        ["2", "Devis en attente"],
      ],
      suivi: [
        ["Lot 97", "Périme dans 30 jours", "À écouler"],
        ["Clinique du Lac", "180 000 F", "Devis envoyé"],
        ["Cabinet Étoile", "95 000 F", "À recouvrer"],
      ],
      signal: "Devis prêt",
    },
  },
  {
    cle: "entreprise",
    nom: "Entreprise et chantier",
    icone: "casque",
    couleur: "#a5b4ff",
    mot: "entreprise.",
    accroche: "De la direction au gardien, chacun sa place.",
    texte: "Bons de caisse, projets, présences, congés, paie et courrier. Chacun ne voit que son travail.",
    points: ["Bon de caisse et trésorerie", "Présences, congés et paie", "Projets, missions et tâches", "Devis, factures et achats"],
    exemple: {
      enseigne: "Lagune Services",
      chiffres: [
        ["9 426 320 F", "Trésorerie disponible"],
        ["3", "Bons à approuver"],
        ["18", "Présents"],
      ],
      suivi: [
        ["Bon de caisse", "85 000 F", "À approuver"],
        ["Chantier Riviera", "Visite demain", "Prévue"],
        ["Congé de Yao", "3 jours", "En attente"],
      ],
      signal: "Bon à approuver",
    },
  },
];

/** Les huit modules mis en avant par Michael, Employés en premier. */
export const MODULES_PHARES: { icone: string; nom: string; texte: string }[] = [
  { icone: "employes", nom: "Employés", texte: "Toute la vie de l’équipe, de l’arrivée à la paie." },
  { icone: "clients", nom: "CRM", texte: "Vos clients, leurs créances et vos prospects." },
  { icone: "ventes", nom: "Ventes", texte: "Devis et ventes suivis jour après jour." },
  { icone: "factures", nom: "Facturation", texte: "Vos factures, à votre nom et à vos couleurs." },
  { icone: "comptabilite", nom: "Comptabilité", texte: "Ce qui entre, ce qui sort, ce qui reste." },
  { icone: "inventaire", nom: "Inventaire", texte: "Les quantités en stock et ce qui manque." },
  { icone: "achat", nom: "Achats", texte: "Vos commandes et vos fournisseurs." },
  { icone: "comptoir", nom: "Point de vente", texte: "Encaissez au comptoir, même quand Internet est coupé." },
];

export const POUR_LES_EMPLOYES: [nom: string, texte: string][] = [
  ["Présences", "Arrivées, départs et retards"],
  ["Congés", "Les demandes et leur accord"],
  ["Paie", "Les salaires de chaque mois"],
  ["Tâches", "Qui fait quoi, et pour quand"],
  ["Planning", "Réunions, rendez-vous et échéances"],
  ["Accès", "Chacun ouvre ce que son poste permet"],
];

export const COMPRIS: [icone: Trait, nom: string][] = [
  ["carte", "Point de vente"],
  ["gens", "Clients et créances"],
  ["boite", "Stock et inventaire"],
  ["courbe", "Comptabilité simple"],
  ["porte", "Personnel et salaires"],
  ["clef", "Accès selon le poste"],
  ["nuage", "Vente sans Internet"],
  ["pinceau", "Votre logo, vos couleurs"],
  ["ecran", "Téléphone et ordinateur"],
  ["clef", "Double vérification"],
  ["feuille", "Export Excel"],
  ["grille", "Plusieurs activités"],
];

export const QUESTIONS: [question: string, reponse: string][] = [
  [
    "Puis-je réunir plusieurs secteurs ?",
    "Oui. Avec un seul compte, vous ouvrez par exemple une entreprise, un dépôt de gaz et une boutique de téléphones. Chaque activité garde sa caisse, son stock, ses couleurs et sa licence.",
  ],
  [
    "Quand ai-je besoin d’Internet ?",
    "Pour créer votre compte, activer une licence et la renouveler. Le reste du temps, vous vendez sans réseau et tout s’envoie quand il revient.",
  ],
  [
    "Mes employés voient-ils mes chiffres ?",
    "Non. Un vendeur vend, mais ne voit ni les dépenses ni les totaux. Vous choisissez l’accès de chacun.",
  ],
  [
    "Que se passe-t-il à la fin de ma licence ?",
    `Vous êtes prévenu ${RAPPELS.slice(0, -1).join(", ")} et ${RAPPELS.at(-1)} jours avant. Vous avez ensuite ${JOURS_DE_GRACE} jours pour renouveler. Après, vous lisez toujours vos données, mais vous n’enregistrez plus rien. Rien n’est effacé.`,
  ],
  ["Sur quels appareils ?", "Téléphone, tablette et ordinateur, avec un écran adapté à chacun."],
  [
    "Et si je perds mon téléphone ?",
    "Votre mot de passe et un code de secours, gardé sur papier, rouvrent votre compte sur un autre appareil.",
  ],
];

/** Donnés par Michael avant la mise en ligne. Tant qu'un champ est vide, la page ne le montre pas. */
export const CONTACT: { whatsapp: string | null; email: string | null; mentions: string | null } = {
  whatsapp: null,
  email: null,
  mentions: null,
};
