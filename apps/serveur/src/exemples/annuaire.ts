import { estCommune, nouvelId, type Carte, type Horaires, type Metier, type PageAnnuaire, type Plage, type Resultat, type Rubrique, type Ville, type Commune } from "@fiessou/noyau";

import type { Appel, Plateau } from "./plateau.ts";

const h = (de: number, a: number): Plage => [de * 60, a * 60];
/** Du lundi au vendredi, puis samedi et dimanche. */
const horaires = (semaine: Plage, samedi: Plage | null = null, dimanche: Plage | null = null): Horaires => [
  ...Array<Plage>(5).fill(semaine),
  samedi,
  dimanche,
];
const TOUJOURS = horaires(h(0, 24), h(0, 24), h(0, 24));

interface Exemple {
  nom: string;
  rubrique: Rubrique;
  lieu: Commune | Ville;
  presentation: string;
  services: [nom: string, detail: string][];
  repere: string;
  position: [latitude: number, longitude: number];
  horaires: Horaires;
}

/** Les pages des entreprises que l'on peut ouvrir dans la démonstration. */
const OUVERTES: Exemple[] = [
  {
    nom: "Lagune Services",
    rubrique: "securite",
    lieu: "Cocody",
    presentation: "Entretien de bureaux, de cliniques et d’agences, avec une équipe technique pour les petites réparations.",
    services: [
      ["Nettoyage de bureaux", "Chaque jour ou chaque semaine, matériel compris"],
      ["Entretien de climatiseurs", "Contrat annuel ou à la demande"],
      ["Petites réparations", "Électricité, plomberie, serrures"],
    ],
    repere: "Deux Plateaux, derrière la pharmacie",
    position: [5.366, -3.998],
    horaires: horaires(h(8, 18), h(8, 13)),
  },
  {
    nom: "Akwaba Médical",
    rubrique: "sante",
    lieu: "Treichville",
    presentation: "Vente et entretien de matériel médical pour les cliniques, les cabinets et les pharmacies.",
    services: [
      ["Lits et mobilier médical", "Livraison et montage"],
      ["Appareils de mesure", "Tensiomètres, balances, thermomètres"],
      ["Entretien du matériel", "Contrat annuel ou à la demande"],
    ],
    repere: "Avenue 16, à côté du laboratoire",
    position: [5.301, -4.009],
    horaires: horaires(h(8, 18), h(9, 13)),
  },
  {
    nom: "Chez Awa",
    rubrique: "restaurant",
    lieu: "Yopougon",
    presentation: "Cuisine ivoirienne, grillades le soir et salle pour vos cérémonies.",
    services: [
      ["Repas sur place", "Attiéké, foutou, grillades"],
      ["Traiteur", "Mariages, baptêmes et repas d’entreprise"],
    ],
    repere: "Maroc, en face de la station",
    position: [5.341, -4.083],
    horaires: horaires(h(10, 24), h(10, 26), h(11, 24)),
  },
  {
    nom: "Traoré Cash",
    rubrique: "boutique",
    lieu: "Adjamé",
    presentation: "Dépôts, retraits et crédit téléphonique au cœur du marché.",
    services: [["Dépôt et retrait", "Wave, Orange, MTN et Moov"]],
    repere: "Marché, entrée du côté de la gare",
    position: [5.357, -4.025],
    horaires: horaires(h(7, 21), h(7, 21), h(9, 14)),
  },
  {
    nom: "Comoé Mobilité",
    rubrique: "vtc",
    lieu: "Marcory",
    presentation: "Courses avec chauffeur, livraisons et location de véhicules à Abidjan et vers l’intérieur du pays.",
    services: [
      ["Transfert vers l’aéroport", "Jour et nuit, sur réservation"],
      ["Location avec chauffeur", "À la journée ou à la semaine"],
      ["Transport du personnel", "Pour les entreprises"],
    ],
    repere: "Zone 4, près du boulevard",
    position: [5.296, -3.982],
    horaires: TOUJOURS,
  },
];

/** D'autres entreprises inventées, qui n'ont qu'une page : pour essayer la recherche. */
const AUTRES: (Exemple & { metier: Metier; couleur: string })[] = [
  {
    nom: "Pierre Bâtiment",
    metier: "construction",
    couleur: "#a3541a",
    rubrique: "btp",
    lieu: "Plateau",
    presentation: "Construction et rénovation de maisons, de bureaux et d’entrepôts.",
    services: [
      ["Construction de bâtiments", "Maisons, bureaux et entrepôts"],
      ["Routes et voirie", "Terrassement, pavage, assainissement"],
      ["Rénovation", "Peinture, étanchéité, électricité"],
    ],
    repere: "Immeuble au bout de la rue du Commerce",
    position: [5.323, -4.02],
    horaires: horaires(h(8, 17.5)),
  },
  {
    nom: "Grenier Distribution",
    metier: "distribution",
    couleur: "#7a4a9a",
    rubrique: "distribution",
    lieu: "Treichville",
    presentation: "Produits alimentaires et d’entretien en gros, pour les boutiques et les maquis.",
    services: [
      ["Vente en gros", "Riz, huile, sucre, conserves"],
      ["Livraison aux boutiques", "Dans toute la ville d’Abidjan"],
    ],
    repere: "Zone portuaire, entrepôt 12",
    position: [5.293, -4.014],
    horaires: horaires(h(7, 18), h(7, 13)),
  },
  {
    nom: "Baobab Numérique",
    metier: "bureau",
    couleur: "#2b5fa8",
    rubrique: "informatique",
    lieu: "Plateau",
    presentation: "Sites internet, réseaux et dépannage pour les petites et moyennes entreprises.",
    services: [
      ["Création de sites internet", "Vitrine ou vente en ligne"],
      ["Réseau et Wi-Fi", "Installation dans vos bureaux"],
      ["Dépannage informatique", "Sur place, sous 24 heures"],
    ],
    repere: "Avenue Chardy, troisième étage",
    position: [5.32, -4.017],
    horaires: horaires(h(8, 18)),
  },
  {
    nom: "Tam-Tam Communication",
    metier: "communication",
    couleur: "#c23b5e",
    rubrique: "communication",
    lieu: "Cocody",
    presentation: "Identité visuelle, affichage et événements d’entreprise.",
    services: [
      ["Logo et identité visuelle", "Avec cartes de visite et papier à en-tête"],
      ["Affichage et impression", "Banderoles, enseignes, véhicules"],
      ["Événements d’entreprise", "Lancements, séminaires, salons"],
    ],
    repere: "Angré, près du château d’eau",
    position: [5.392, -3.985],
    horaires: horaires(h(9, 18)),
  },
  {
    nom: "Caravane Logistique",
    metier: "transport",
    couleur: "#2f6b4f",
    rubrique: "logistique",
    lieu: "Port-Bouët",
    presentation: "Transport de marchandises, du port d’Abidjan vers tout le pays.",
    services: [
      ["Transport par camion", "De 5 à 30 tonnes"],
      ["Transit et douane", "Conteneurs et groupage"],
    ],
    repere: "Vridi, route du canal",
    position: [5.257, -4.005],
    horaires: horaires(h(6, 20), h(6, 14)),
  },
  {
    nom: "Cabinet Équilibre",
    metier: "bureau",
    couleur: "#8a5a14",
    rubrique: "conseil",
    lieu: "Plateau",
    presentation: "Comptabilité, paie et déclarations pour les petites entreprises.",
    services: [
      ["Tenue de comptabilité", "Chaque mois, au plan SYSCOHADA"],
      ["Paie et déclarations", "CNPS et impôt sur les salaires"],
      ["Création d’entreprise", "Statuts et formalités"],
    ],
    repere: "Boulevard de la République, cinquième étage",
    position: [5.326, -4.021],
    horaires: horaires(h(8, 17.5)),
  },
  {
    nom: "Savane Agro",
    metier: "distribution",
    couleur: "#5c7f22",
    rubrique: "agriculture",
    lieu: "Bouaké",
    presentation: "Achat et transformation d’anacarde, semences et matériel agricole.",
    services: [
      ["Semences et engrais", "Conseil compris"],
      ["Matériel agricole", "Vente et location"],
    ],
    repere: "Route de Katiola, après le grand carrefour",
    position: [7.71, -5.035],
    horaires: horaires(h(7, 17), h(7, 12)),
  },
  {
    nom: "Le Palmier",
    metier: "restaurant",
    couleur: "#b3262e",
    rubrique: "maquis",
    lieu: "Cocody",
    presentation: "Poulet braisé et poisson grillé, en terrasse, jusque tard dans la nuit.",
    services: [["Repas sur place", "Poulet braisé, poisson grillé, alloco"]],
    repere: "Riviera, au bord de la grande voie",
    position: [5.355, -3.967],
    horaires: horaires(h(10, 26), h(10, 28), h(10, 26)),
  },
  {
    nom: "Hôtel Bougainvillier",
    metier: "hotel",
    couleur: "#2f6f9f",
    rubrique: "hotel",
    lieu: "Yamoussoukro",
    presentation: "Chambres climatisées, restaurant et salle de réunion.",
    services: [
      ["Chambres", "Simples, doubles et familiales"],
      ["Salle de réunion", "Jusqu’à 40 personnes, repas possibles"],
    ],
    repere: "Quartier Habitat, derrière le marché",
    position: [6.818, -5.277],
    horaires: TOUJOURS,
  },
  {
    nom: "La Luciole",
    metier: "restaurant",
    couleur: "#5a3a9a",
    rubrique: "bar",
    lieu: "Marcory",
    presentation: "Musique et cocktails, du soir au petit matin.",
    services: [["Location de la salle", "Anniversaires et soirées privées"]],
    repere: "Zone 4, rue des bars",
    position: [5.299, -3.979],
    horaires: horaires(h(18, 29), h(18, 30), h(18, 26)),
  },
  {
    nom: "Zoum Livraison",
    metier: "transport",
    couleur: "#c4590c",
    rubrique: "livreur",
    lieu: "Abobo",
    presentation: "Vos colis à moto dans tout Abidjan, avec une photo à l’arrivée.",
    services: [["Livraison à moto", "Colis jusqu’à 20 kg"]],
    repere: "Gare, face au commissariat",
    position: [5.418, -4.018],
    horaires: TOUJOURS,
  },
  {
    nom: "Résidence Sable",
    metier: "hotel",
    couleur: "#4d7a3a",
    rubrique: "residence",
    lieu: "Grand-Bassam",
    presentation: "Appartements meublés à deux pas de la plage.",
    services: [["Appartements meublés", "À la nuit, à la semaine ou au mois"]],
    repere: "Quartier France, près du phare",
    position: [5.197, -3.734],
    horaires: horaires(h(8, 22), h(8, 22), h(8, 22)),
  },
];

/** Les adresses de connexion des patrons de la démonstration. */
const PATRONS: Record<string, string> = {
  "Lagune Services": "directrice@exemple.ci",
  "Chez Awa": "patronne@exemple.ci",
  "Akwaba Médical": "gerante@exemple.ci",
  "Traoré Cash": "kiosque@exemple.ci",
  "Comoé Mobilité": "transport@exemple.ci",
};

/** Remplit l'annuaire. À appeler en dernier : les entreprises de la démonstration existent déjà. */
export async function semerAnnuaire(plateau: Plateau): Promise<void> {
  let numero = 80;
  const pageDe = (x: Exemple, telephone: string): PageAnnuaire => {
    const domaine = `${x.nom.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase()}.exemple`;
    return {
      publiee: true,
      rubrique: x.rubrique,
      ...(estCommune(x.lieu) ? { ville: "Abidjan", commune: x.lieu } : { ville: x.lieu, commune: null }),
      presentation: x.presentation,
      services: x.services.map(([nom, detail]) => ({ nom, detail })),
      telephone,
      whatsapp: telephone,
      email: `contact@${domaine}`,
      site: `https://www.${domaine}`,
      adresse: `${x.lieu}, Côte d’Ivoire`,
      repere: x.repere,
      position: { latitude: x.position[0], longitude: x.position[1] },
      horaires: x.horaires as PageAnnuaire["horaires"],
    };
  };
  const suivant = () => `+22507000000${numero++}`;

  const entres = new Map<string, Appel>();
  for (const x of OUVERTES) {
    const patron = await plateau.revenir(PATRONS[x.nom]!);
    entres.set(x.nom, patron);
    const { entreprises } = (await patron("/compte", undefined, "GET")) as { entreprises: { id: string; nom: string }[] };
    await patron(`/entreprises/${entreprises.find((e) => e.nom === x.nom)!.id}/annuaire`, pageDe(x, suivant()), "PUT");
  }

  const autre = await plateau.inscrire("Annuaire d’exemple", "annuaire@exemple.ci", "+2250700000099");
  for (const x of AUTRES) {
    const id = nouvelId();
    await autre(`/entreprises/${id}`, { nom: x.nom, metier: x.metier, taille: "equipe" }, "PUT");
    await autre(`/entreprises/${id}`, { couleur: x.couleur }, "PATCH");
    await autre(`/entreprises/${id}/annuaire`, pageDe(x, suivant()), "PUT");
  }

  const { cartes } = (await autre("/annuaire", undefined, "GET")) as Resultat;
  const demander = (de: string, a: string, service: string | null, besoin: string) => {
    const { id } = cartes.find((c: Carte) => c.nom === a)!;
    return entres.get(de)!(`/annuaire/${id}/devis`, { id: nouvelId(), service, besoin });
  };
  await demander("Akwaba Médical", "Lagune Services", "Nettoyage de bureaux", "Bureaux de 120 m² et un dépôt à Treichville, deux passages par semaine.");
  await demander("Chez Awa", "Lagune Services", "Entretien de climatiseurs", "Quatre climatiseurs dans la salle, à nettoyer avant les fêtes.");
  await demander("Lagune Services", "Akwaba Médical", "Appareils de mesure", "Deux tensiomètres et une balance pour notre infirmerie.");
  await demander("Lagune Services", "Pierre Bâtiment", "Rénovation", "Peinture de trois bureaux et reprise de l’étanchéité du toit.");
  await demander("Lagune Services", "Comoé Mobilité", "Transport du personnel", "Navette matin et soir pour douze personnes, de Yopougon à Cocody.");
}
