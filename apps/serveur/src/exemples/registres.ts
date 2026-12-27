import {
  CLE_DIRECTION,
  cleDiscussion,
  concernes,
  jourDe,
  nouvelId,
  registreDe,
  type Contenu,
  type Corps,
  type Fichier,
  type Membre,
  type Moyen,
  type Valeurs,
} from "@fiessou/noyau";

import type { Appel, Plateau } from "./plateau.ts";

const JOUR = 86_400_000;

/** Un PDF d'une page, écrit à la main : une pièce jointe d'exemple qui s'ouvre vraiment. */
function pdf(titre: string, ...lignes: string[]): Uint8Array {
  const texte = (t: string) => t.replace(/[()\\]/g, "\\$&").replaceAll("’", "'");
  const page = `BT /F1 20 Tf 60 770 Td (${texte(titre)}) Tj /F1 12 Tf ${lignes.map((l) => `0 -26 Td (${texte(l)}) Tj`).join(" ")} ET`;
  const objets = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let fichier = "%PDF-1.4\n";
  const places = objets.map((o, i) => {
    const place = fichier.length;
    fichier += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return `${String(place).padStart(10, "0")} 00000 n \n`;
  });
  const debut = fichier.length;
  fichier += `xref\n0 6\n0000000000 65535 f \n${places.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${debut}\n%%EOF`;
  return Buffer.from(fichier, "latin1");
}
type Quelquun = { id: string; nom: string };

/** Projets, tâches, missions, achats, véhicules, courrier : de quoi remplir chaque registre d'une entreprise inventée. */
export async function semerRegistres(s: {
  entreprise: string;
  plateau: Plateau;
  directrice: Appel;
  comptable: Appel;
  equipe: (Quelquun & { appel: Appel | null })[];
}) {
  const dans = (jours: number) => jourDe(Date.now() + jours * JOUR);
  const de = (prenom: string): Quelquun => {
    const { id, nom } = s.equipe.find((p) => p.nom.startsWith(prenom))!;
    return { id, nom };
  };
  const compteurs = new Map<string, number>();
  type Fiche = { lien: { registre: string; ficheId: string; pour: string[] }; ref: Quelquun };

  /** Une fiche, puis les statuts qu'elle a traversés. */
  async function fiche(registre: string, valeurs: Valeurs, ilYA: number, statuts: string[] = [], auteur?: string): Promise<Fiche> {
    const r = registreDe(registre)!;
    const par = auteur ? de(auteur) : null;
    const lien = { registre, ficheId: nouvelId(), pour: [...new Set([...concernes(r, valeurs), ...(par ? [par.id] : [])])] };
    const rang = (compteurs.get(registre) ?? 0) + 1;
    compteurs.set(registre, rang);
    const numero = r.prefixe ? `${r.prefixe}02-${String(rang).padStart(6, "0")}` : null;
    const qui = (auteur && s.equipe.find((p) => p.nom.startsWith(auteur))!.appel) || s.directrice;
    await s.plateau.noter(s.entreprise, qui, [{ type: "fiche.creee", corps: { ...lien, numero, par, valeurs }, ilYA }]);
    for (const [i, statut] of statuts.entries())
      await s.plateau.noter(s.entreprise, s.directrice, [
        { type: "fiche.statut", corps: { ...lien, statut, note: "" }, ilYA: ilYA - 0.1 * (i + 1) },
      ]);
    const titre = valeurs[r.titre ?? r.champs[0]!.cle];
    return { lien, ref: { id: lien.ficheId, nom: typeof titre === "string" ? titre : (titre as Quelquun).nom } };
  }
  const regler = (f: Fiche, montant: number, moyen: Moyen, ilYA: number) =>
    s.plateau.noter(s.entreprise, s.comptable, [
      {
        type: "fiche.reglee",
        corps: { ...f.lien, montant, moyen, motif: registreDe(f.lien.registre)!.nom, libelle: f.ref.nom },
        ilYA,
      },
    ]);
  const dire = (f: Fiche, prenom: string, texte: string, ilYA: number) =>
    s.plateau.noter(s.entreprise, s.equipe.find((p) => p.nom.startsWith(prenom))!.appel!, [
      { type: "fiche.note", corps: { ...f.lien, texte } satisfies Corps<"fiche.note">, ilYA },
    ]);
  const points = (...liste: [string, boolean][]) => liste.map(([texte, fait]) => ({ texte, fait }));

  const froid = await fiche(
    "fournisseurs",
    { nom: "Froid Équipement", contact: "M. Gnamien", telephone: "05 00 00 01 01", secteur: "Climatisation", delai: 30 },
    26,
  );
  const papeterie = await fiche(
    "fournisseurs",
    { nom: "Papeterie du Plateau", telephone: "05 00 00 01 02", secteur: "Fournitures de bureau", delai: 0 },
    26,
  );

  const hall = await fiche(
    "projets",
    {
      nom: "Climatisation, Résidence Les Manguiers",
      responsable: de("Issa"),
      equipe: [de("Serge"), de("Mariam")],
      lieu: "Marcory, Abidjan",
      budget: 850_000,
      prix: 990_000,
      debut: dans(-12),
      fin: dans(9),
      etapes: points(
        ["Relevé sur place", true],
        ["Achat des climatiseurs", true],
        ["Pose des trois appareils", false],
        ["Essais et réception", false],
      ),
      description: "Fourniture et pose de trois climatiseurs dans le hall d’entrée.",
    },
    13,
    ["en_cours"],
  );
  await dire(hall, "Issa", "Supports posés. Les appareils arrivent lundi.", 2);
  await fiche(
    "projets",
    {
      nom: "Entretien, École Horizon",
      responsable: de("Clarisse"),
      lieu: "Yopougon, Abidjan",
      budget: 400_000,
      prix: 640_000,
      debut: dans(6),
      fin: dans(96),
    },
    3,
  );

  const commande = await fiche(
    "commandes",
    {
      fournisseur: froid.ref,
      lignes: [{ articleId: null, nom: "Climatiseur 2 chevaux", prix: 195_000, quantite: 3 }],
      total: 585_000,
      livraison: dans(1),
      projet: hall.ref,
    },
    8,
    ["envoyee"],
  );
  await fiche(
    "factures_fournisseurs",
    {
      fournisseur: froid.ref,
      reference: "FE-2261",
      date: dans(-6),
      echeance: dans(5),
      montant: 585_000,
      commande: commande.ref,
      projet: hall.ref,
    },
    6,
  );
  const encre = await fiche(
    "factures_fournisseurs",
    { fournisseur: papeterie.ref, reference: "PP-118", date: dans(-15), echeance: dans(-15), montant: 74_000 },
    15,
  );
  await regler(encre, 74_000, "orange", 14);
  const cuivre = await fiche(
    "depenses_projet",
    { projet: hall.ref, objet: "Tubes de cuivre et supports", categorie: "materiaux", montant: 96_000 },
    7,
    ["approuvee"],
    "Issa",
  );
  await regler(cuivre, 96_000, "wave", 6);
  await fiche(
    "depenses_projet",
    { projet: hall.ref, objet: "Location d’une nacelle", categorie: "location", montant: 60_000 },
    0.2,
    [],
    "Issa",
  );
  const poseur = await fiche(
    "prestataires",
    { nom: "Koffi Froid", metier: "Frigoriste", telephone: "05 00 00 01 03", zone: "Abidjan sud", tarif: 35_000, unite: "jour" },
    12,
  );
  await fiche(
    "prestations",
    { prestataire: poseur.ref, objet: "Raccordement des appareils", date: dans(2), montant: 70_000, projet: hall.ref },
    4,
    ["confirmee"],
  );
  const manoeuvre = await fiche("intervenants", { nom: "Yaya Coulibaly", metier: "Manœuvre", mode: "journee", taux: 6000 }, 12);
  await fiche(
    "bons_paiement",
    {
      intervenant: manoeuvre.ref,
      projet: hall.ref,
      periode: "Cette semaine",
      quantite: 4,
      taux: 6000,
      montant: 24_000,
      travail: "Percement et nettoyage",
    },
    1,
  );

  await fiche(
    "taches",
    {
      titre: "Confirmer la livraison des climatiseurs",
      responsable: de("Mariam"),
      priorite: "urgente",
      echeance: dans(0),
      projet: hall.ref,
    },
    2,
  );
  await fiche(
    "taches",
    {
      titre: "Relancer la Clinique des Palmes",
      responsable: de("Clarisse"),
      priorite: "haute",
      echeance: dans(-1),
      points: points(["Appeler la comptable", true], ["Renvoyer la facture", false]),
    },
    5,
    ["en_cours"],
  );
  await fiche("taches", { titre: "Vidange du véhicule de livraison", responsable: de("Serge"), priorite: "normale", echeance: dans(4) }, 3);
  await fiche("taches", { titre: "Classer les factures de novembre", responsable: de("Nadège"), priorite: "normale" }, 16, ["terminee"]);
  await fiche(
    "rapports_journaliers",
    {
      auteur: de("Issa"),
      date: dans(-1),
      travail: "Pose des supports au 1er étage.",
      difficultes: "Coupure de courant l’après-midi.",
      demain: "Passage des câbles.",
    },
    1,
    [],
    "Issa",
  );

  const hilux = await fiche(
    "vehicules",
    { designation: "Toyota Hilux", immatriculation: "0000 AA 01", conducteur: de("Serge"), energie: "gasoil", kilometrage: 84_300 },
    25,
  );
  await fiche("echeances_auto", { vehicule: hilux.ref, nature: "assurance", date: dans(12), cout: 185_000 }, 20);
  await fiche("echeances_auto", { vehicule: hilux.ref, nature: "visite", date: dans(74), cout: 25_000 }, 20);
  const plein = await fiche(
    "pleins",
    { vehicule: hilux.ref, date: dans(-3), litres: 60, montant: 43_000, kilometrage: 84_120, station: "Marcory" },
    3,
    [],
    "Serge",
  );
  await regler(plein, 43_000, "especes", 3);
  const mission = await fiche(
    "missions",
    {
      titre: "Livraison et installation à Bouaké",
      nature: "livraison",
      charge: de("Serge"),
      lieu: "Bouaké",
      depart: dans(3),
      retour: dans(5),
      vehicule: hilux.ref,
      budget: 120_000,
      etapes: points(["Charger le matériel", false], ["Faire signer le bon de livraison", false]),
    },
    2,
  );
  await fiche(
    "perdiems",
    { beneficiaire: de("Serge"), mission: mission.ref, journalier: 15_000, jours: 3, montant: 45_000, debut: dans(3) },
    1,
  );

  await fiche(
    "prospects",
    {
      nom: "Hôtel Baie Claire",
      contact: "Mme Aké, intendante",
      telephone: "05 00 00 01 04",
      ville: "Grand-Bassam",
      potentiel: 1_800_000,
      commercial: de("Clarisse"),
      relance: dans(1),
    },
    9,
    ["en_discussion"],
  );
  await fiche(
    "affaires",
    { titre: "Contrat annuel, Hôtel Baie Claire", montant: 1_800_000, probabilite: 40, cloture: dans(25), commercial: de("Clarisse") },
    6,
    ["proposition"],
  );
  const commercial = await fiche(
    "commerciaux",
    { nom: "Clarisse N’Dri", collaborateur: de("Clarisse"), origine: "interne", objectif: 2_000_000 },
    25,
  );
  await fiche("commissions", { commercial: commercial.ref, mois: "Mois en cours", ca: 1_278_000, taux: 300, commission: 38_340 }, 1);

  await fiche(
    "informatique",
    {
      designation: "HP ProBook 450",
      categorie: "portable",
      serie: "EXEMPLE-01",
      utilisateur: de("Nadège"),
      site: "Siège",
      garantie: dans(210),
      valeur: 420_000,
    },
    25,
  );
  await fiche("licences", { logiciel: "Antivirus", type: "abonnement", postes: 5, expiration: dans(18), cout: 60_000 }, 25);
  const groupe = await fiche(
    "materiels",
    { designation: "Groupe électrogène 10 kVA", type: "engin", code: "MAT-001", site: "Siège", affecte: de("Issa"), valeur: 1_650_000 },
    25,
  );
  await fiche("interventions", { objet: "Vidange du groupe", nature: "preventif", materiel: groupe.ref, date: dans(2), cout: 35_000 }, 4);
  const rame = await fiche("fournitures", { designation: "Rame de papier A4", unite: "Rame", seuil: 5 }, 25);
  await fiche("mouvements_fournitures", { fourniture: rame.ref, sens: "entree", quantite: 20, date: dans(-15) }, 15);
  await fiche(
    "mouvements_fournitures",
    { fourniture: rame.ref, sens: "sortie", quantite: 16, date: dans(-4), beneficiaire: de("Mariam") },
    4,
  );

  await fiche(
    "creneaux",
    {
      titre: "Réunion d’équipe",
      statut: "reunion",
      date: dans(1),
      debut: "08:30",
      fin: "09:30",
      lieu: "Salle de réunion",
      participants: [de("Awa"), de("Nadège"), de("Issa"), de("Clarisse")],
    },
    3,
  );
  await fiche(
    "creneaux",
    {
      titre: "Visite de l’École Horizon",
      statut: "rendez_vous",
      date: dans(2),
      debut: "15:00",
      lieu: "Yopougon",
      participants: [de("Clarisse")],
    },
    2,
  );
  await fiche("contacts", { nom: "Standard", service: "Siège", telephone: "07 00 00 00 01", email: "contact@exemple.ci" }, 25);
  await fiche("contacts", { nom: "Issa Bamba", fonction: "Technicien d’astreinte", service: "Technique", telephone: "05 00 00 00 05" }, 25);
  await fiche("anniversaires", { personne: de("Mariam"), date: dans(5) }, 25);
  await fiche(
    "pv",
    {
      type: "reunion",
      objet: "Réunion de lancement, Résidence Les Manguiers",
      date: dans(-12),
      lieu: "Siège",
      participants: [de("Awa"), de("Issa"), de("Serge")],
      projet: hall.ref,
      points: "Calendrier de pose. Accès au hall entre 8 h et 17 h.",
      decisions: "Issa commande les appareils. Serge assure la livraison.",
    },
    12,
    ["a_valider", "publie"],
  );
  await fiche(
    "reglement",
    {
      titre: "Article 1 : horaires de travail",
      texte: "Le travail commence à 8 h et finit à 17 h, du lundi au vendredi. Un retard se signale avant 8 h.",
      effet: dans(-30),
    },
    25,
  );
  await fiche(
    "reglement",
    {
      titre: "Article 2 : tenue et sécurité",
      texte: "Les équipements de protection sont obligatoires sur chaque site d’intervention.",
      effet: dans(-30),
    },
    25,
  );
  await fiche(
    "courrier_arrivee",
    {
      objet: "Demande de devis",
      correspondant: "Pharmacie du Carrefour",
      nature: "lettre",
      date: dans(-2),
      impute: de("Clarisse"),
      delai: dans(2),
      instructions: "Préparer un devis pour les vitres.",
    },
    2,
    ["impute"],
  );
  await fiche(
    "courrier_arrivee",
    { objet: "Avis d’échéance d’assurance", correspondant: "Assurances Lagunaires", nature: "document", date: dans(0) },
    0.3,
  );
  await fiche("courrier_depart", { objet: "Offre de services", correspondant: "Hôtel Baie Claire", canal: "coursier", date: dans(-1) }, 1, [
    "expedie",
  ]);
  await fiche(
    "transmissions",
    {
      objet: "Plans du hall",
      sens: "interne",
      destinataire: de("Issa"),
      mention: "execution",
      pieces: points(["Plan du rez-de-chaussée", false], ["Schéma électrique", false]),
      limite: dans(1),
    },
    2,
    ["transmise"],
  );
  await fiche(
    "dossiers",
    { nom: "Attestation d’assurance", dossier: "Administratif", categorie: "administratif", expiration: dans(12) },
    25,
  );
  await fiche(
    "contrats_tiers",
    {
      intitule: "Bail du siège",
      sens: "bailleur",
      partenaire: "SCI Les Cocotiers",
      montant: 350_000,
      debut: dans(-340),
      fin: dans(25),
      tacite: true,
      preavis: 90,
    },
    25,
  );
  await fiche("charges_fixes", { libelle: "Internet du siège", genre: "abonnement", montant: 45_000, echeance: dans(3) }, 10);
  await fiche(
    "soumissions",
    {
      intitule: "Entretien de bâtiments administratifs",
      autorite: "Mairie, exemple",
      type: "public",
      limite: dans(6),
      budget: 12_000_000,
      montant: 10_800_000,
      responsable: de("Awa"),
      pieces: points(["Attestation fiscale", true], ["Caution provisoire", false]),
    },
    7,
    ["en_preparation"],
  );
  const enquete = await fiche(
    "enquetes",
    {
      titre: "Satisfaction des clients",
      questions: points(["Êtes-vous satisfait du service ?", false], ["Que faut-il améliorer ?", false]),
      objectif: 20,
    },
    10,
    ["ouverte"],
  );
  await fiche(
    "reponses_enquete",
    { enquete: enquete.ref, repondant: "Client de Marcory", lieu: "Marcory", reponses: ["Oui", "Venir plus tôt le matin"] },
    3,
    [],
    "Mariam",
  );

  // Fichiers : un dossier partagé, une archive scellée, une réunion, des caméras.
  const deposer = (qui: Appel, nom: string, contenu: Uint8Array) =>
    qui(`/entreprises/${s.entreprise}/fichiers/${nouvelId()}?nom=${encodeURIComponent(nom)}`, contenu, "PUT") as Promise<Fichier>;
  const joindre = async (f: Fiche, nom: string, contenu: Uint8Array, ilYA: number) =>
    s.plateau.noter(s.entreprise, s.directrice, [
      { type: "fiche.fichier", corps: { ...f.lien, fichier: await deposer(s.directrice, nom, contenu) }, ilYA },
    ]);
  const modeles = await fiche(
    "dossiers_partages",
    { nom: "Modèles de l’entreprise", membres: [de("Mariam"), de("Clarisse"), de("Nadège")], description: "Les modèles à jour." },
    15,
  );
  await joindre(modeles, "Modèle de compte rendu.pdf", pdf("Compte rendu de visite", "Date :", "Client :", "Travaux faits :"), 15);
  const archive = await fiche("archives", { titre: "Statuts de la société", rubrique: "Juridique" }, 20);
  await joindre(archive, "Statuts.pdf", pdf("Statuts", "Lagune Services, entreprise d’exemple"), 20);
  await fiche(
    "reunions",
    {
      titre: "Point de la semaine",
      date: dans(1),
      heure: "09:00",
      duree: "min60",
      participants: [de("Awa"), de("Nadège"), de("Issa"), de("Serge")],
      lieu: "Salle de réunion",
      ordre: "Chantier Les Manguiers\nTrésorerie\nPlanning des véhicules",
    },
    1,
  );
  const siege = await fiche("sites_cameras", { nom: "Siège", nature: "bureau", adresse: "Cocody, Abidjan", marque: "hikvision" }, 20);
  await fiche("cameras", { nom: "Entrée principale", site: siege.ref, canal: 1, emplacement: "Portail" }, 20);
  await fiche("cameras", { nom: "Parking", site: siege.ref, canal: 2, emplacement: "Cour" }, 20, ["panne"]);

  // Messagerie : une discussion à deux et un groupe.
  const direction: Membre = { cle: CLE_DIRECTION, nom: "La direction" };
  const membre = (prenom: string): Membre => ({ cle: de(prenom).id, nom: de(prenom).nom });
  const ecrire = (auteur: Membre, conversation: string, membres: Membre[], contenu: Contenu, ilYA: number) =>
    s.plateau.noter(s.entreprise, s.equipe.find((p) => p.id === auteur.cle)?.appel ?? s.directrice, [
      {
        type: "message.envoye",
        corps: { conversation, membres, pour: membres.map((m) => m.cle), de: auteur.cle, contenu, fichier: null },
        ilYA,
      },
    ]);
  const texte = (t: string): Contenu => ({ genre: "texte", texte: t });
  const issa = membre("Issa");
  const duo = cleDiscussion(direction.cle, issa.cle);
  await ecrire(direction, duo, [direction, issa], texte("Bonjour Issa, où en est la pose aux Manguiers ?"), 0.12);
  await ecrire(issa, duo, [direction, issa], texte("Bonjour Madame. Deux appareils sur trois sont posés."), 0.1);
  const chantier = [direction, issa, membre("Serge"), membre("Mariam")];
  const conversation = nouvelId();
  await s.plateau.noter(s.entreprise, s.directrice, [
    {
      type: "message.groupe",
      corps: {
        conversation,
        nom: "Chantier Les Manguiers",
        membres: chantier,
        pour: chantier.map((m) => m.cle),
        de: direction.cle,
      },
      ilYA: 2,
    },
  ]);
  await ecrire(chantier[2]!, conversation, chantier, texte("Le véhicule est prêt pour demain."), 0.9);
  await ecrire(
    direction,
    conversation,
    chantier,
    { genre: "sondage", question: "Quelle heure pour le départ ?", options: ["7 h", "8 h"], multiple: false },
    0.2,
  );
}
