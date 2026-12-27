import {
  BAREME_CI,
  jourDe,
  jourSemaine,
  nouvelId,
  preparerBulletin,
  REGLAGES_PRESENCES,
  TAILLE_PAQUET,
  totaliserPiece,
  type Contrat,
  type Corps,
  type Rh,
} from "@fiessou/noyau";

import type { Appel, Evenement, Plateau } from "./plateau.ts";

const JOUR = 86_400_000;

interface Salarie {
  id: string;
  nom: string;
  poste: string;
  salaire: number;
  appel: Appel | null;
}

/** Contrats, présences, congés, paie, devis et factures d'une entreprise inventée. */
export async function semerGestion(s: {
  entreprise: string;
  plateau: Plateau;
  directrice: Appel;
  comptable: Appel;
  commerciale: Appel;
  gardien: Appel;
  equipe: Salarie[];
}) {
  const noter = (qui: Appel, ...evenements: Evenement[]) => s.plateau.noter(s.entreprise, qui, evenements);
  const de = (prenom: string) => s.equipe.find((p) => p.nom.startsWith(prenom))!;
  const lien = ({ id, nom }: { id: string; nom: string }) => ({ id, nom });
  const maintenant = Date.now();
  const dans = (jours: number) => jourDe(maintenant + jours * JOUR);

  // Les contrats, puis la paie du mois passé.
  const SITUATIONS: [Contrat["situation"], number, string][] = [
    ["marie", 3, "2022-03-01"],
    ["marie", 2, "2023-01-09"],
    ["celibataire", 1, "2024-06-03"],
    ["celibataire", 0, "2025-02-03"],
    ["marie", 1, "2023-09-04"],
    ["celibataire", 0, "2025-05-05"],
    ["marie", 4, "2024-01-08"],
    ["veuf", 2, "2024-10-01"],
  ];
  const contrats = s.equipe.map((p, i): Contrat => {
    const [situation, enfants, embauche] = SITUATIONS[i]!;
    return {
      personne: lien(p),
      type: i === 3 ? "cdd" : "cdi",
      embauche,
      fin: i === 3 ? dans(38) : null,
      situation,
      enfants,
      cnps: "",
      categorie: "",
      salaire: p.salaire,
      transport: 30_000,
    };
  });
  await noter(
    s.directrice,
    { type: "reglages.paie", corps: { bareme: BAREME_CI, verifie: true }, ilYA: 25 },
    ...contrats.map((corps): Evenement => ({ type: "contrat.enregistre", corps, ilYA: 25 })),
  );
  const debutMois = new Date(new Date(maintenant).getFullYear(), new Date(maintenant).getMonth(), 1).getTime();
  const moisPasse = jourDe(debutMois - JOUR).slice(0, 7);
  const sansAbsence: Rh = { reglages: REGLAGES_PRESENCES, presences: [], conges: [], soldes: {} };
  for (const [i, contrat] of contrats.entries()) {
    const transport = { libelle: "Transport", montant: contrat.transport, nature: "non_imposable" as const };
    const b = preparerBulletin(nouvelId(), moisPasse, contrat, s.equipe[i]!.poste, sansAbsence, BAREME_CI, [transport]);
    const payeur = contrat.personne.nom === de("Nadège").nom ? s.directrice : s.comptable;
    await noter(payeur, { type: "bulletin.etabli", corps: { ...b, numero: `B02-${String(i + 1).padStart(6, "0")}` }, ilYA: 24 });
    const { bulletinId, personne, mois } = b;
    await noter(payeur, {
      type: "bulletin.paye",
      corps: { bulletinId, personne, mois, montant: b.calcul.net, avance: 0, moyen: "banque" },
      ilYA: 23,
    });
  }

  // Le gardien note les arrivées et les départs, quelques retards compris.
  const pointages: Evenement[] = [];
  const minuit = Date.parse(`${jourDe(maintenant)}T00:00:00Z`);
  for (let recul = 30; recul >= 0; recul--) {
    const jour = minuit - recul * JOUR;
    if (jour < debutMois || !REGLAGES_PRESENCES.joursTravailles.includes(jourSemaine(jourDe(jour)))) continue;
    for (const [i, p] of s.equipe.entries()) {
      if (p.nom.startsWith("Mariam") && (recul === 9 || recul === 10)) continue;
      const retard = (i * 7 + recul * 5) % 11 === 0 ? 47 : 0;
      const heures: ["arrivee" | "depart", number][] = [
        ["arrivee", 7 * 60 + 42 + ((i * 5 + recul * 3) % 22) + retard],
        ["depart", 17 * 60 + ((i * 11 + recul * 7) % 35)],
      ];
      for (const [sens, minutes] of heures) {
        const le = jour + minutes * 60_000;
        if (le < maintenant)
          pointages.push({
            type: "presence.notee",
            corps: { personne: lien(p), sens, correction: null },
            ilYA: (maintenant - le) / JOUR,
          });
      }
    }
  }
  for (let i = 0; i < pointages.length; i += TAILLE_PAQUET) await noter(s.gardien, ...pointages.slice(i, i + TAILLE_PAQUET));

  // Le solde de chacun à la fin du mois passé, sinon tout l'historique serait dû.
  await noter(
    s.directrice,
    ...s.equipe.map((p, i): Evenement => ({
      type: "conge.solde",
      corps: { personne: lien(p), jour: jourDe(debutMois - JOUR), centiemes: 400 + ((i * 370) % 1900) },
      ilYA: 24,
    })),
  );

  let numeroConge = 0;
  const demanderConge = async (
    prenom: string,
    corps: Pick<Corps<"conge.demande">, "genre" | "motif" | "debut" | "fin"> & Partial<Corps<"conge.demande">>,
    ilYA: number,
    traitement?: Corps<"conge.decide">["traitement"],
  ) => {
    const p = de(prenom);
    const congeId = nouvelId();
    const numero = `C02-${String(++numeroConge).padStart(6, "0")}`;
    await noter(p.appel ?? s.directrice, { type: "conge.demande", corps: { ...corps, congeId, demandeur: lien(p), numero }, ilYA });
    if (traitement !== undefined)
      await noter(s.directrice, {
        type: "conge.decide",
        corps: { congeId, demandeur: lien(p), accord: true, raison: "", traitement },
        ilYA: ilYA - 0.2,
      });
  };
  await demanderConge("Mariam", { genre: "absence", motif: "Enfant malade", debut: dans(-10), fin: dans(-9) }, 11, "payee");
  await demanderConge("Issa", { genre: "conge", nature: "paye", motif: "Congé payé", debut: dans(12), fin: dans(23) }, 4, null);
  await demanderConge("Serge", { genre: "conge", nature: "paye", motif: "Congé payé", debut: dans(30), fin: dans(37) }, 0.3);
  await demanderConge(
    "Clarisse",
    { genre: "permission", motif: "Rendez-vous médical", debut: dans(2), fin: dans(2), heureDebut: "10:00", heureFin: "12:30" },
    0.1,
  );

  // Devis et factures.
  const clients = [
    ["Clinique des Palmes", "+2250700000011"],
    ["Pharmacie du Carrefour", "+2250700000012"],
    ["Résidence Les Manguiers", "+2250700000013"],
    ["École Horizon", null],
  ].map(([nom, telephone]) => ({ id: nouvelId(), nom: nom!, telephone: telephone ?? null }));
  await noter(
    s.commerciale,
    ...clients.map(({ id, nom, telephone }): Evenement => ({
      type: "client.enregistre",
      corps: { clientId: id, nom, telephone, retire: false },
      ilYA: 24,
    })),
  );
  const compte = { devis: 0, facture: 0 };
  const emettre = async (
    genre: "devis" | "facture",
    client: number,
    objet: string,
    lignes: [string, number, number][],
    ilYA: number,
    echeance: number,
    origine: string | null = null,
  ) => {
    const pieceId = nouvelId();
    const toutes = lignes.map(([nom, prix, quantite]) => ({ articleId: null, nom, prix, quantite }));
    const { total } = totaliserPiece(toutes, 0, 1800);
    const numero = `${genre === "devis" ? "DV" : "F"}02-${String(++compte[genre]).padStart(6, "0")}`;
    const qui = lien(clients[client]!);
    await noter(s.commerciale, {
      type: "piece.emise",
      corps: { pieceId, genre, numero, client: qui, objet, lignes: toutes, remise: 0, tva: 1800, total, echeance: dans(echeance), origine },
      ilYA,
    });
    return { pieceId, client: qui, total, lignes };
  };
  const regler = (p: { pieceId: string; client: { id: string; nom: string } }, montant: number, moyen: "banque" | "wave", ilYA: number) =>
    noter(s.comptable, { type: "piece.reglee", corps: { pieceId: p.pieceId, client: p.client, montant, moyen }, ilYA });

  const entretien = await emettre(
    "facture",
    0,
    "Entretien des locaux",
    [
      ["Entretien mensuel", 420_000, 1],
      ["Produits", 38_000, 1],
    ],
    22,
    -4,
  );
  await regler(entretien, 200_000, "banque", 12);
  const vitres = await emettre("facture", 1, "Nettoyage des vitres", [["Nettoyage des vitres", 95_000, 1]], 15, 5);
  await regler(vitres, vitres.total, "wave", 7);
  const pose = await emettre(
    "devis",
    2,
    "Climatisation du hall",
    [
      ["Climatiseur 2 chevaux", 285_000, 3],
      ["Pose et mise en service", 45_000, 3],
    ],
    13,
    10,
  );
  await noter(s.commerciale, { type: "piece.repondue", corps: { pieceId: pose.pieceId, client: pose.client, accord: true }, ilYA: 9 });
  await emettre("facture", 2, "Climatisation du hall", pose.lignes, 8, 20, pose.pieceId);
  await emettre("devis", 3, "Entretien des salles de classe", [["Entretien, trimestre", 640_000, 1]], 2, 28);
}
