import { MOTIF_AVANCE, nouvelId, type Acces, type Corps, type TypeOperation } from "@fiessou/noyau";

import logos from "./logos.json" with { type: "json" };
import { semerGestion } from "./gestion.ts";
import { semerRegistres } from "./registres.ts";
import type { Appel, Evenement, Personnage, Plateau } from "./plateau.ts";

/** Une entreprise inventée, pour montrer le module Entreprise. */
export async function semerEntreprise(plateau: Plateau): Promise<Personnage[]> {
  const entreprise = nouvelId();
  /** Note une opération comme si elle avait été faite il y a `jours` jours et `heures` heures. */
  const noter = <T extends TypeOperation>(qui: Appel, type: T, corps: Corps<T>, jours = 0, heures = 0) =>
    plateau.noter(entreprise, qui, [{ type, corps, ilYA: jours + heures / 24 } as Evenement]);

  const [email, telephone] = ["directrice@exemple.ci", "+2250700000001"];
  const directrice = await plateau.inscrire("Estelle Aka", email, telephone);
  await directrice(`/entreprises/${entreprise}`, { nom: "Lagune Services", metier: "bureau", taille: "entreprise" }, "PUT");
  await directrice(
    `/entreprises/${entreprise}`,
    {
      adresse: "Cocody, Abidjan",
      telephone: "07 00 00 00 01",
      slogan: "Vos locaux entre de bonnes mains",
      couleur: "#173e68",
      accent: "#f2b134",
      logo: logos.entreprise,
    },
    "PATCH",
  );

  const PERSONNEL: [string, string, string, Acces | null, number][] = [
    ["Awa Koné", "Directrice adjointe", "Direction", "gerant", 600_000],
    ["Nadège Yapi", "Comptable", "Comptabilité", "comptable", 350_000],
    ["Serge Yao", "Chauffeur", "Transport", "employe", 150_000],
    ["Mariam Touré", "Assistante", "Direction", "employe", 180_000],
    ["Issa Bamba", "Technicien", "Technique", "employe", 220_000],
    ["Clarisse N’Dri", "Commerciale", "Commercial", "vendeur", 250_000],
    ["Adama Traoré", "Gardien", "Accueil et sécurité", "gardien", 100_000],
    ["Marthe Kouamé", "Agente d’entretien", "Accueil et sécurité", null, 90_000],
  ];
  const equipe = new Map<string, { id: string; nom: string; appel: Appel | null; numero: string }>();
  for (const [i, [nom, poste, service, acces, salaire]] of PERSONNEL.entries()) {
    const id = nouvelId();
    const numero = `+22505000000${String(i + 1).padStart(2, "0")}`;
    const affectations = [{ entrepriseId: entreprise, poste, service, acces }];
    await directrice(`/personnel/${id}`, { nom, telephone: numero, affectations, payeePar: entreprise, salaire }, "PUT");
    let appel: Appel | null = null;
    if (acces) {
      appel = await plateau.employe(numero);
    }
    equipe.set(nom.split(" ")[0]!, { id, nom, appel, numero });
  }
  const fiche = (prenom: string) => {
    const { id, nom } = equipe.get(prenom)!;
    return { id, nom };
  };
  const telephoneDe = (prenom: string) => equipe.get(prenom)!.appel!;
  const nadege = telephoneDe("Nadège");
  const adama = telephoneDe("Adama");

  for (const [vers, montant] of [
    ["banque", 8_450_000],
    ["orange", 780_000],
    ["wave", 450_000],
    ["especes", 600_000],
  ] as const)
    await noter(nadege, "fonds.mouvement", { montant, de: null, vers, motif: "Solde d’ouverture" }, 24);

  type Genre = "achat" | "avance";
  /** Une demande menée jusqu'à l'étape voulue. Âge en jours. */
  async function demander(
    prenom: string,
    genre: Genre,
    motif: string,
    detail: string,
    montant: number,
    jours: number,
    jusque: "attente" | "validee" | "refusee" | "payee",
    moyen: Corps<"demande.payee">["moyen"] = "especes",
  ) {
    const demandeur = fiche(prenom);
    const demandeId = nouvelId();
    const base = { demandeId, genre, motif, detail, montant, demandeur };
    // Le numéro du bon vient d'ordinaire de l'appareil.
    const numero = `BC02-${String(++bons).padStart(6, "0")}`;
    await noter(equipe.get(prenom)!.appel ?? nadege, "demande.faite", { ...base, numero }, jours, 3);
    if (jusque === "attente") return;
    const accord = jusque !== "refusee";
    await noter(
      directrice,
      "demande.decidee",
      { demandeId, demandeur, accord, raison: accord ? "" : "On garde l’ancien jusqu’en janvier" },
      jours,
      2,
    );
    if (jusque === "payee") await noter(nadege, "demande.payee", { ...base, moyen }, jours, 1);
  }
  let bons = 0;
  await demander("Serge", "achat", "Carburant", "Plein du véhicule de livraison", 45_000, 20, "payee");
  await demander("Issa", "achat", "Entretien, réparation", "Climatiseur de la salle de réunion", 85_000, 17, "payee", "orange");
  await demander("Clarisse", "achat", "Frais de mission", "Visite de clients à San-Pédro", 120_000, 14, "payee", "wave");
  await demander("Mariam", "achat", "Fournitures, petit matériel", "Téléphone de bureau", 65_000, 12, "refusee");
  await demander("Marthe", "avance", MOTIF_AVANCE, "", 30_000, 10, "payee");
  await demander("Serge", "avance", MOTIF_AVANCE, "", 50_000, 8, "payee", "orange");
  await demander("Serge", "achat", "Carburant", "Livraison à Yamoussoukro", 40_000, 5, "payee");
  await demander("Issa", "achat", "Fournitures, petit matériel", "Câbles et prises", 38_500, 1, "validee");
  await demander("Serge", "achat", "Carburant", "Livraison à Bouaké", 75_000, 0, "attente");
  await demander("Mariam", "achat", "Fournitures, petit matériel", "Papier et encre pour l’imprimante", 32_000, 0, "attente");
  await demander("Clarisse", "avance", MOTIF_AVANCE, "", 60_000, 0, "attente");

  await noter(nadege, "depense", { montant: 350_000, motif: "Loyer", moyen: "banque" }, 22);
  await noter(nadege, "depense", { montant: 64_000, motif: "Électricité, eau", moyen: "orange" }, 11);
  await noter(nadege, "fonds.mouvement", { montant: 200_000, de: "banque", vers: "especes", motif: "Approvisionnement de la caisse" }, 6);
  const vendre = (nom: string, prix: number, moyen: Corps<"demande.payee">["moyen"], jours: number) =>
    noter(
      nadege,
      "vente",
      { lignes: [{ articleId: null, nom, prix, quantite: 1 }], total: prix, paiement: { genre: "comptant", moyen } },
      jours,
    );
  await vendre("Contrat d’entretien, clinique", 1_250_000, "banque", 9);
  await vendre("Installation, agence de Marcory", 480_000, "wave", 3);

  const visite = async (nom: string, prenom: string | null, motif: string, jours: number, heures: number, duree: number | null) => {
    const visiteId = nouvelId();
    const hote = prenom ? fiche(prenom) : null;
    await noter(adama, "visite.arrivee", { visiteId, nom, hote, motif }, jours, heures);
    if (duree !== null) await noter(adama, "visite.depart", { visiteId, hote }, jours, heures - duree);
  };
  await visite("Mme Diallo", "Nadège", "Dépôt de facture", 1, 5, 1);
  await visite("Coursier", null, "Colis", 1, 3, 0.1);
  await visite("M. Kouassi", "Clarisse", "Devis", 0, 0.6, null);
  await visite("M. Ehui", "Issa", "Livraison de matériel", 0, 0.2, null);

  await semerGestion({
    entreprise,
    plateau,
    directrice,
    comptable: nadege,
    commerciale: telephoneDe("Clarisse"),
    gardien: adama,
    equipe: PERSONNEL.map(([nom, poste, , , salaire]) => ({ ...equipe.get(nom.split(" ")[0]!)!, poste, salaire })),
  });

  await semerRegistres({
    entreprise,
    plateau,
    directrice,
    comptable: nadege,
    equipe: PERSONNEL.map(([nom]) => equipe.get(nom.split(" ")[0]!)!),
  });

  const personnage = (prenom: string, role: string): Personnage => ({
    cle: `lagune-${prenom.toLowerCase()}`,
    entreprise: "Lagune Services",
    nom: equipe.get(prenom)!.nom,
    role,
    entrer: plateau.entrerEmploye(equipe.get(prenom)!.numero),
  });
  return [
    {
      cle: "lagune-patron",
      entreprise: "Lagune Services",
      nom: "Estelle Aka",
      role: "Directrice générale",
      entrer: plateau.entrerPatron(email),
    },
    personnage("Nadège", "Comptable"),
    personnage("Clarisse", "Commerciale"),
    personnage("Serge", "Chauffeur"),
    personnage("Adama", "Gardien"),
  ];
}
