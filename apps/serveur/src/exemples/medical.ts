import { ajouterJours, jourDe, nouvelId, totaliserPiece, type Corps, type Moyen, type Valeurs } from "@fiessou/noyau";

import logos from "./logos.json" with { type: "json" };
import type { Appel, Evenement, Personnage, Plateau } from "./plateau.ts";

type Quelquun = { id: string; nom: string };

/** Un négociant en matériel médical inventé : ses articles, ses prix et ses clients n'existent pas. */
export async function semerMedical(plateau: Plateau): Promise<Personnage[]> {
  const entreprise = nouvelId();
  const [email, telephone, comptableTel, commercialeTel] = ["gerante@exemple.ci", "+2250700000003", "+2250500000031", "+2250500000032"];
  const gerante = await plateau.inscrire("Mireille Assi", email, telephone);
  await gerante(`/entreprises/${entreprise}`, { nom: "Akwaba Médical", metier: "medical", taille: "equipe" }, "PUT");
  await gerante(
    `/entreprises/${entreprise}`,
    {
      adresse: "Treichville, Abidjan",
      telephone: "07 00 00 00 03",
      slogan: "Le matériel qui soigne",
      couleur: "#0f6b5c",
      accent: "#e9b44c",
      logo: logos.medical,
    },
    "PATCH",
  );
  const ajouter = async (nom: string, poste: string, acces: "comptable" | "vendeur", numero: string, salaire: number) => {
    const id = nouvelId();
    const affectations = [{ entrepriseId: entreprise, poste, service: null, acces }];
    await gerante(`/personnel/${id}`, { nom, telephone: numero, affectations, payeePar: entreprise, salaire }, "PUT");
    return { id, nom };
  };
  await ajouter("Hervé Zadi", "Comptable", "comptable", comptableTel, 280_000);
  const safi = await ajouter("Safi Ouattara", "Déléguée commerciale", "vendeur", commercialeTel, 200_000);
  const [comptable, commerciale] = [await plateau.employe(comptableTel), await plateau.employe(commercialeTel)];
  const noter = (qui: Appel, ...evenements: Evenement[]) => plateau.noter(entreprise, qui, evenements);
  const dans = (jours: number) => ajouterJours(jourDe(Date.now()), jours);
  const fiche = async (registre: string, valeurs: Valeurs, ilYA: number, pour: string[] = []) => {
    const ficheId = nouvelId();
    await noter(gerante, { type: "fiche.creee", corps: { registre, ficheId, pour, par: null, valeurs }, ilYA });
    return { id: ficheId, nom: String(valeurs.nom ?? valeurs.reference ?? "") };
  };

  await noter(
    comptable,
    ...(
      [
        ["banque", 6_200_000],
        ["wave", 340_000],
        ["especes", 185_000],
      ] as const
    ).map(
      ([vers, montant]): Evenement => ({ type: "fonds.mouvement", corps: { montant, de: null, vers, motif: "Solde d’ouverture" }, ilYA: 26 }),
    ),
  );

  // Les articles, avec de quoi remplir une offre technique.
  const ARTICLES: [nom: string, prix: number, cout: number, seuil: number, reference: string, code: string, categorie: string, marque: string, unite: string, technique: string][] = [
    ["Gants d’examen en nitrile, taille M", 6500, 4300, 40, "GEX-NM", "6189000000017", "Consommables", "Lagoprotect", "Boîte de 100", "Non poudrés, non stériles, ambidextres."],
    ["Seringue 5 ml avec aiguille", 9000, 6100, 30, "SER-05", "6189000000024", "Consommables", "Lagoprotect", "Boîte de 100", "Trois pièces, stérile, usage unique, aiguille 21G."],
    ["Compresses stériles 10 × 10 cm", 4500, 2800, 25, "CMP-10", "6189000000031", "Consommables", "Lagoprotect", "Boîte de 50", "Gaze de coton, 8 plis, sachets de 2."],
    ["Bandelettes de glycémie", 12_500, 8200, 20, "GLY-50", "6189000000048", "Diagnostic", "Sanvia", "Boîte de 50", "Résultat en 5 secondes, goutte de 0,6 µl."],
    ["Tensiomètre électronique au bras", 38_000, 24_500, 6, "TEN-B2", "6189000000055", "Diagnostic", "Sanvia", "Pièce", "Écran rétroéclairé.\nMémoire de 2 × 90 mesures.\nBrassard de 22 à 42 cm.\nPiles ou secteur."],
    ["Oxymètre de pouls", 25_000, 14_800, 6, "OXY-01", "6189000000062", "Diagnostic", "Sanvia", "Pièce", "Mesure SpO2 de 70 à 100 %.\nArrêt automatique après 8 secondes."],
    ["Lit médicalisé électrique", 1_150_000, 760_000, 1, "LIT-E3", "6189000000079", "Mobilier", "Ivoirmed", "Pièce", "Trois fonctions : hauteur, dossier, jambes.\nCharge maximale : 200 kg.\nBarrières escamotables.\nRoues de 125 mm, frein central."],
    ["Potence à perfusion", 45_000, 28_000, 3, "POT-04", "6189000000086", "Mobilier", "Ivoirmed", "Pièce", "Inox, hauteur de 135 à 220 cm, quatre crochets, cinq roulettes."],
  ];
  const articles = ARTICLES.map((a) => ({ id: nouvelId(), nom: a[0], prix: a[1] }));
  const article = (debut: string) => articles.find((a) => a.nom.startsWith(debut))!;
  await noter(
    gerante,
    ...ARTICLES.flatMap(([nom, prix, cout, seuil, reference, codeBarres, categorie, marque, unite, caracteristiques], i): Evenement[] => {
      const articleId = articles[i]!.id;
      return [
        { type: "article.enregistre", corps: { articleId, nom, prix, retire: false }, ilYA: 26 },
        {
          type: "article.detaille",
          corps: { articleId, reference, codeBarres, categorie, marque, unite, seuil, caracteristiques },
          ilYA: 26,
        },
        { type: "article.cout", corps: { articleId, cout }, ilYA: 26 },
      ];
    }),
  );
  const lot = (debut: string, numero: string, peremption: string | null, quantite: number, fournisseur: string, ilYA: number): Evenement => ({
    type: "lot.recu",
    corps: { lotId: nouvelId(), articleId: article(debut).id, nom: article(debut).nom, numero, peremption, quantite, fournisseur },
    ilYA,
  });
  await noter(
    gerante,
    lot("Gants", "NM2511", dans(610), 135, "Medi Import", 25),
    lot("Seringue", "SR5390", dans(58), 60, "Medi Import", 25),
    lot("Seringue", "SR5512", dans(420), 60, "Medi Import", 25),
    lot("Compresses", "CP1180", dans(21), 18, "Medi Import", 25),
    lot("Compresses", "CP1342", dans(500), 40, "Medi Import", 12),
    lot("Bandelettes", "GL0127", dans(260), 45, "Sanvia Afrique", 25),
    lot("Tensiomètre", "TB-26-118", null, 14, "Sanvia Afrique", 25),
    lot("Oxymètre", "OX-26-044", null, 9, "Sanvia Afrique", 25),
    lot("Lit", "LE3-0711", null, 5, "Ivoirmed", 20),
    lot("Potence", "PO-0230", null, 12, "Ivoirmed", 20),
  );

  const entrepot = await fiche("depots", { nom: "Entrepôt de Vridi", type: "entrepot", adresse: "Vridi, Port-Bouët" }, 24);
  const clinique = await fiche("depots", { nom: "Dépôt-vente Clinique des Lagunes", type: "depot_vente", adresse: "Marcory" }, 18);
  const transfert = (debut: string, quantite: number, vers: Quelquun, ilYA: number): Evenement => ({
    type: "depot.transfert",
    corps: { articleId: article(debut).id, nom: article(debut).nom, quantite, de: null, vers: vers.id },
    ilYA,
  });
  await noter(gerante, transfert("Lit", 3, entrepot, 19), transfert("Potence", 6, entrepot, 19), transfert("Tensiomètre", 3, clinique, 17));

  const importateur = await fiche("fournisseurs", { nom: "Medi Import", secteur: "Consommables", telephone: "05 00 00 00 41", delai: 30 }, 26);
  await fiche("fournisseurs", { nom: "Sanvia Afrique", secteur: "Diagnostic", telephone: "05 00 00 00 42", delai: 45 }, 26);
  await fiche("fournisseurs", { nom: "Ivoirmed", secteur: "Mobilier médical", telephone: "05 00 00 00 43", delai: 30 }, 26);
  await fiche(
    "factures_fournisseurs",
    { fournisseur: importateur, reference: "MI-2210", date: dans(-20), echeance: dans(10), montant: 944_000, tva: 144_000 },
    20,
  );
  const lignesDe = (choix: [string, number][]) =>
    choix.map(([debut, quantite]) => ({ articleId: article(debut).id, nom: article(debut).nom, prix: article(debut).prix, quantite }));
  const commande = [["Gants", 100], ["Seringue", 60]] as [string, number][];
  const lignesAchat = lignesDe(commande).map((l) => ({ ...l, prix: ARTICLES.find((a) => a[0] === l.nom)![2] }));
  const totalAchat = lignesAchat.reduce((s, l) => s + l.prix * l.quantite, 0);
  const bon = await fiche("commandes", { fournisseur: importateur, lignes: lignesAchat, total: totalAchat, livraison: dans(4) }, 5);
  await noter(gerante, {
    type: "fiche.statut",
    corps: { registre: "commandes", ficheId: bon.id, pour: [], statut: "envoyee" },
    ilYA: 4,
  });
  await noter(gerante, {
    type: "revient.enregistre",
    corps: {
      revientId: nouvelId(),
      numero: "PR01-000001",
      reference: "Arrivage de lits, novembre",
      fournisseur: "Ivoirmed",
      devise: "EUR",
      taux: 655_957,
      coefficient: 15_000,
      lignes: [
        { articleId: article("Lit").id, nom: article("Lit").nom, quantite: 5, prix: 86_000 },
        { articleId: article("Potence").id, nom: article("Potence").nom, quantite: 12, prix: 3200 },
      ],
      frais: [
        { libelle: "Frais bancaires", montant: 62_000 },
        { libelle: "FDI", montant: 48_000 },
        { libelle: "Frais de douane", montant: 815_000 },
        { libelle: "Frais de transitaire", montant: 260_000 },
        { libelle: "Livraison jusqu’au magasin", montant: 95_000 },
      ],
    },
    ilYA: 20,
  });

  // Les clients et leurs factures. Safi touche une commission sur ce qu'ils paient.
  const CLIENTS = ["Clinique des Lagunes", "Pharmacie du Plateau fleuri", "Centre de santé Espérance", "Cabinet du Dr Kassi"];
  const clients = CLIENTS.map((nom) => ({ id: nouvelId(), nom }));
  await noter(
    commerciale,
    ...clients.map(
      (c, i): Evenement => ({
        type: "client.enregistre",
        corps: { clientId: c.id, nom: c.nom, telephone: `+225050000005${i + 1}`, retire: false },
        ilYA: 25,
      }),
    ),
  );
  const delegue = await fiche(
    "commerciaux",
    { nom: safi.nom, collaborateur: safi, origine: "interne", objectif: 2_000_000, taux: 200, taux_objectif: 350, base: "encaisse" },
    25,
    [safi.id],
  );
  const compteurs = { devis: 0, facture: 0 };
  const emettre = async (genre: "devis" | "facture", qui: Quelquun, objet: string, choix: [string, number][], ilYA: number, echeance: number) => {
    const lignes = lignesDe(choix);
    const corps = {
      pieceId: nouvelId(),
      genre,
      client: qui,
      objet,
      lignes,
      tva: 1800,
      total: totaliserPiece(lignes, 0, 1800).total,
      echeance: dans(echeance),
      commercial: delegue,
      numero: `${genre === "devis" ? "DV" : "F"}03-${String(++compteurs[genre]).padStart(6, "0")}`,
    } satisfies Corps<"piece.emise">;
    await noter(commerciale, { type: "piece.emise", corps, ilYA });
    return corps;
  };
  const [lagunes, pharmacie, esperance, kassi] = clients as [Quelquun, Quelquun, Quelquun, Quelquun];
  const lits = await emettre("facture", lagunes, "Équipement de deux chambres", [["Lit", 2], ["Potence", 2], ["Tensiomètre", 2]], 14, 16);
  const gants = await emettre("facture", pharmacie, "", [["Gants", 70], ["Compresses", 12]], 11, -3);
  await emettre("facture", esperance, "Consommables du trimestre", [["Seringue", 40], ["Gants", 30], ["Bandelettes", 10]], 9, 21);
  // Arrivé après la dernière livraison, oublié sur l'étagère : il a périmé.
  await noter(gerante, lot("Bandelettes", "GL0093", dans(-2), 7, "Sanvia Afrique", 8));
  await emettre("devis", kassi, "Ouverture du cabinet", [["Lit", 1], ["Tensiomètre", 2], ["Oxymètre", 2]], 2, 28);
  const regler = (p: Corps<"piece.emise">, montant: number, moyen: Moyen, ilYA: number) =>
    noter(comptable, { type: "piece.reglee", corps: { pieceId: p.pieceId, client: p.client, numero: p.numero, montant, moyen }, ilYA });
  await regler(lits, lits.total, "banque", 6);
  await regler(gants, 200_000, "wave", 3);
  await noter(commerciale, {
    type: "piece.livree",
    corps: {
      pieceId: lits.pieceId,
      client: lagunes,
      numero: "BL03-000001",
      lignes: [
        { rang: 0, nom: lits.lignes[0]!.nom, quantite: 1 },
        { rang: 1, nom: lits.lignes[1]!.nom, quantite: 2 },
        { rang: 2, nom: lits.lignes[2]!.nom, quantite: 2 },
      ],
      receveur: "Mme Koffi, surveillante",
    },
    ilYA: 12,
  });
  await noter(
    comptable,
    { type: "depense", corps: { montant: 250_000, motif: "Loyer", moyen: "banque" }, ilYA: 22 },
    { type: "depense", corps: { montant: 42_000, motif: "Électricité, eau", moyen: "wave" }, ilYA: 10 },
    { type: "depense", corps: { montant: 18_000, motif: "Transport", moyen: "especes" }, ilYA: 7 },
  );

  // La caisse du comptoir : hier clôturée avec un petit écart, aujourd'hui ouverte.
  const vendre = (choix: [string, number][], moyen: Moyen, ilYA: number): Evenement => {
    const lignes = lignesDe(choix);
    return { type: "vente", corps: { lignes, total: lignes.reduce((s, l) => s + l.prix * l.quantite, 0), paiement: { genre: "comptant", moyen } }, ilYA };
  };
  const hier = nouvelId();
  const encaisse = [
    { nom: "Espèces", montant: 32_500 },
    { nom: "Wave", montant: 38_000 },
  ];
  await noter(
    commerciale,
    { type: "caisse.ouverte", corps: { sessionId: hier, fond: 20_000 }, ilYA: 1.3 },
    vendre([["Gants", 1], ["Seringue", 1], ["Compresses", 1]], "especes", 1.25),
    vendre([["Bandelettes", 1]], "especes", 1.2),
    vendre([["Tensiomètre", 1]], "wave", 1.15),
    // Il manque 300 F dans le tiroir.
    {
      type: "caisse.cloturee",
      corps: {
        sessionId: hier,
        numero: "Z03-000001",
        fond: 20_000,
        attendu: 52_500,
        compte: 52_200,
        encaisse,
        ventes: 3,
        coupures: [
          { valeur: 10_000, nombre: 4 },
          { valeur: 5000, nombre: 2 },
          { valeur: 1000, nombre: 2 },
          { valeur: 200, nombre: 1 },
        ],
        note: "Erreur de monnaie sur une vente",
      },
      ilYA: 1,
    },
    { type: "caisse.ouverte", corps: { sessionId: nouvelId(), fond: 20_000 }, ilYA: 0.05 },
    vendre([["Gants", 2]], "especes", 0.02),
    vendre([["Oxymètre", 1]], "wave", 0.01),
  );

  const personnage = (cle: string, nom: string, role: string, entrer: Personnage["entrer"]) => ({ cle, entreprise: "Akwaba Médical", nom, role, entrer });
  return [
    personnage("medical-gerante", "Mireille Assi", "Gérante du négoce", plateau.entrerPatron(email)),
    personnage("medical-comptable", "Hervé Zadi", "Comptable", plateau.entrerEmploye(comptableTel)),
    personnage("medical-commerciale", safi.nom, "Déléguée commerciale", plateau.entrerEmploye(commercialeTel)),
  ];
}
