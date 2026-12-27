import { beforeEach, describe, expect, it } from "vitest";

import {
  ajouterJours,
  balance,
  balanceAgee,
  calculerCommission,
  calculerRevient,
  coutMoyen,
  Depot,
  equilibree,
  jourDe,
  modulesPour,
  niveauPeremption,
  nouvelId,
  peutVoir,
  repartirLots,
  resteALivrer,
  resultat,
  trancheDe,
  trouverCode,
  type Entreprise,
  type LotRecu,
  type Mouvement,
} from "../src/index.ts";
import { baseMemoire } from "./aide.ts";

const minuit = new Date().setHours(0, 0, 0, 0);
const jour = jourDe(Date.now());
const entreprise = (reste: Partial<Entreprise> = {}): Entreprise => ({
  id: nouvelId(),
  nom: "Akwaba Médical",
  metier: "medical",
  taille: "equipe",
  role: "proprietaire",
  depassement: "bloquer",
  telephone: null,
  adresse: null,
  marque: { slogan: null, couleur: null, accent: null, logo: null },
  equipe: [],
  moi: null,
  ...reste,
});
const client = { id: nouvelId(), nom: "Clinique Exemple" };

let depot: Depot;
let articleId: string;
beforeEach(async () => {
  depot = await Depot.ouvrir(baseMemoire());
  await depot.definirEntreprise(entreprise());
  articleId = nouvelId();
  await depot.ajouter("article.enregistre", { articleId, nom: "Gants", prix: 3500, retire: false });
});
const recevoir = (numero: string, peremption: string | null, quantite: number) => {
  const lotId = nouvelId();
  return depot
    .ajouter("lot.recu", { lotId, articleId, nom: "Gants", numero, peremption, quantite, fournisseur: "" })
    .then(() => lotId);
};
const lots = async () => Object.fromEntries((await depot.etat(minuit)).lots.map((l) => [l.numero, l.reste]));
const facturer = async (quantite: number, reste = {}) => {
  const pieceId = nouvelId();
  const lignes = [{ articleId, nom: "Gants", prix: 3500, quantite }];
  await depot.ajouter("piece.emise", { pieceId, genre: "facture", client, lignes, tva: 1800, total: Math.round(3500 * quantite * 1.18), ...reste });
  return { pieceId, lignes, total: Math.round(3500 * quantite * 1.18) };
};

describe("lots", () => {
  it("sort d’abord le lot qui périme le premier, et rend la marchandise au bon lot", async () => {
    await recevoir("LOIN", ajouterJours(jour, 400), 10);
    await recevoir("PROCHE", ajouterJours(jour, 40), 10);
    const f = await facturer(12);
    expect(await lots()).toEqual({ PROCHE: 0, LOIN: 8 });
    const [proche] = (await depot.etat(minuit)).lots;
    expect(proche!.sorties).toMatchObject([{ client: client.nom, quantite: 10 }]);
    await depot.ajouter("piece.annulee", { ...f, client, genre: "facture", raison: "Erreur" });
    expect(await lots()).toEqual({ PROCHE: 10, LOIN: 10 });
    expect((await depot.etat(minuit)).articles[0]!.stock).toBe(20);
  });

  it("garde un lot périmé hors de la vente jusqu’à sa sortie", async () => {
    const vieux = await recevoir("VIEUX", ajouterJours(jour, -1), 4);
    await recevoir("BON", ajouterJours(jour, 100), 5);
    const [a] = (await depot.etat(minuit)).articles;
    expect([a!.stock, a!.perime]).toEqual([9, 4]);
    await facturer(5);
    expect(await lots()).toEqual({ VIEUX: 4, BON: 0 });
    const sortie = { lotId: vieux, articleId, nom: "Gants", motif: "perime" as const };
    await expect(depot.ajouter("lot.sorti", { ...sortie, quantite: 5 })).rejects.toThrow("dépasse");
    await depot.ajouter("lot.sorti", { ...sortie, quantite: 4 });
    expect(await lots()).toEqual({ VIEUX: 0, BON: 0 });
    expect((await depot.etat(minuit)).articles[0]!.stock).toBe(0);
  });

  it("garde toujours lots et reste sans lot égaux au stock", () => {
    const id = nouvelId();
    const recu = (n: string, peremption: string | null, le: number): LotRecu => ({
      id: n,
      articleId: id,
      article: "",
      numero: n,
      peremption,
      recu: 0,
      fournisseur: "",
      le,
    });
    const m = (le: number, ecart: number, lotId: string | null = null, pieceId: string | null = null): Mouvement => ({
      articleId: id,
      ecart,
      le,
      lotId,
      pieceId,
      libelle: "",
      client: null,
    });
    // Un stock d'avant, une vente de trop, un arrivage tardif, un avoir, un inventaire à la baisse.
    const mouvements = [m(1, 3), m(2, -5, null, "p1"), m(3, 10, "a"), m(4, 6, "b"), m(5, -9, null, "p2"), m(6, 9, null, "p2"), m(7, -4), m(8, 2)];
    for (let n = 1; n <= mouvements.length; n++) {
      const passes = mouvements.slice(0, n);
      const r = repartirLots([recu("a", "2030-01-01", 3), recu("b", null, 4)], passes);
      expect(r.lots.every((l) => l.reste >= 0)).toBe(true);
      expect(r.sansLot + r.lots.reduce((s, l) => s + l.reste, 0)).toBe(passes.reduce((s, x) => s + x.ecart, 0));
    }
  });

  it("prévient à 30 et 90 jours", () => {
    const dans = (n: number) => niveauPeremption(ajouterJours(jour, n), jour);
    expect([-1, 0, 30, 31, 90, 91].map(dans)).toEqual(["perime", "critique", "critique", "proche", "proche", "bon"]);
  });
});

describe("fiche article et dépôts", () => {
  it("retrouve un article par son code et cache le coût au vendeur", async () => {
    await depot.ajouter("article.detaille", { articleId, reference: "GN-100", codeBarres: "6181234567890" });
    await depot.ajouter("article.cout", { articleId, cout: 2100 });
    const { articles } = await depot.etat(minuit);
    expect(articles[0]).toMatchObject({ cout: 2100, detail: { reference: "GN-100" } });
    expect(trouverCode(articles, " gn-100 ")?.id).toBe(articleId);
    expect(trouverCode(articles, "618")).toBeUndefined();
    const vendeur = { role: "vendeur" as const, personneId: null };
    for (const type of ["article.cout", "revient.enregistre", "caisse.cloturee", "ecriture.passee"])
      expect(peutVoir(vendeur, { type, corps: {} })).toBe(false);
    expect(peutVoir(vendeur, { type: "article.detaille", corps: {} })).toBe(true);
    expect([coutMoyen(10, 1000, 10, 2000), coutMoyen(-3, 1000, 10, 2000), coutMoyen(5, null, 1, 700)]).toEqual([1500, 2000, 700]);
  });

  it("déplace la marchandise sans changer le stock, et jamais plus qu’il n’y en a", async () => {
    await recevoir("A", null, 20);
    const entrepot = nouvelId();
    const t = { articleId, nom: "Gants" };
    await depot.ajouter("depot.transfert", { ...t, quantite: 8, de: null, vers: entrepot });
    await expect(depot.ajouter("depot.transfert", { ...t, quantite: 9, de: entrepot, vers: null })).rejects.toThrow("n’en contient que 8");
    await depot.ajouter("depot.transfert", { ...t, quantite: 3, de: entrepot, vers: null });
    const e = await depot.etat(minuit);
    expect(e.depots.contenu).toEqual([{ depotId: entrepot, articleId, quantite: 5 }]);
    expect(e.articles[0]!.stock).toBe(20);
  });
});

describe("caisse", () => {
  it("attend le fond et les espèces, et corrige la trésorerie de l’écart", async () => {
    const sessionId = nouvelId();
    await depot.ajouter("caisse.ouverte", { sessionId, fond: 10_000 });
    const vendre = (total: number, moyen: "especes" | "wave") =>
      depot.ajouter("vente", { lignes: [{ articleId: null, nom: "Vente", prix: total, quantite: 1 }], total, paiement: { genre: "comptant", moyen } });
    await vendre(5000, "especes");
    await vendre(7000, "wave");
    await depot.ajouter("depense", { montant: 1500, motif: "Transport" });
    const { ouverte } = (await depot.etat(minuit)).caisse;
    expect(ouverte).toMatchObject({ attendu: 13_500, ventes: 2 });
    const coupures = [
      { valeur: 10_000 as const, nombre: 1 },
      { valeur: 1000 as const, nombre: 3 },
    ];
    const z = { sessionId, fond: 10_000, attendu: 13_500, encaisse: ouverte!.encaisse, ventes: 2, coupures, note: "" };
    await expect(depot.ajouter("caisse.cloturee", { ...z, compte: 13_500 })).rejects.toThrow("coupures");
    await depot.ajouter("caisse.cloturee", { ...z, compte: 13_000 });
    await expect(depot.ajouter("caisse.cloturee", { ...z, compte: 13_000 })).rejects.toThrow("déjà clôturée");
    const e = await depot.etat(minuit);
    expect(e.caisse.ouverte).toBeNull();
    expect(e.bureau!.soldes.find((s) => s.moyen === "especes")!.montant).toBe(3000);
    expect(e.bureau!.soldesSaisis).toBe(false);
  });
});

describe("prix de revient", () => {
  it("répartit les frais selon la valeur, en devise", () => {
    const r = calculerRevient({
      taux: 655_957,
      coefficient: 12_500,
      lignes: [
        { articleId: null, nom: "Lit", quantite: 2, prix: 100_000 },
        { articleId: null, nom: "Potence", quantite: 10, prix: 2050 },
      ],
      frais: [{ libelle: "Douane", montant: 723_194 }],
    });
    expect(r.achat).toBe(1_446_385);
    expect(r.revient).toBe(1_446_385 + 723_194);
    expect(r.coefficientRevient).toBe(15_000);
    expect(r.lignes[0]).toMatchObject({ achat: 655_957, cout: 983_936 });
    expect(r.lignes[0]!.vente).toBe(1_229_920);
  });
});

describe("livraisons", () => {
  it("se fait en plusieurs fois, jamais au-delà de la facture", async () => {
    const f = await facturer(10);
    const livrer = (quantite: number) =>
      depot.ajouter("piece.livree", { pieceId: f.pieceId, client, lignes: [{ rang: 0, nom: "Gants", quantite }] });
    await livrer(6);
    await expect(livrer(5)).rejects.toThrow("dépasse");
    await livrer(4);
    const [p] = (await depot.etat(minuit)).pieces;
    expect(resteALivrer(p!.lignes, p!.livraisons)).toEqual([0]);
    // La facture a déjà sorti la marchandise.
    expect((await depot.etat(minuit)).articles[0]!.stock).toBe(-10);
  });
});

describe("créances et commissions", () => {
  it("range chaque dette par ancienneté", () => {
    const il = (n: number) => ajouterJours(jour, -n);
    expect([-5, 0, 1, 30, 31, 60, 61, 90, 91].map((n) => trancheDe(il(n), jour))).toEqual(
      ["non_echu", "non_echu", "j30", "j30", "j60", "j60", "j90", "j90", "plus"],
    );
    const dettes = [
      { id: "1", libelle: "", echeance: il(10), reste: 500 },
      { id: "2", libelle: "", echeance: il(200), reste: 300 },
    ];
    expect(balanceAgee(dettes, jour)).toMatchObject({ j30: 500, plus: 300 });
  });

  it("commissionne ce qui est encaissé hors taxes, au taux de l’objectif une fois atteint", async () => {
    const id = nouvelId();
    const f = await facturer(100, { commercial: { id, nom: "Awa" } });
    await depot.ajouter("piece.reglee", { pieceId: f.pieceId, client, montant: f.total / 2, moyen: "banque" });
    const { pieces } = await depot.etat(minuit);
    const awa = (valeurs: object) => ({ id, registre: "commerciaux", valeurs }) as never;
    const mois = jour.slice(0, 7);
    expect(calculerCommission(awa({ taux: 300 }), pieces, mois)).toMatchObject({ ca: 175_000, commission: 5250, atteint: null });
    expect(calculerCommission(awa({ taux: 300, taux_objectif: 500, objectif: 175_000 }), pieces, mois).commission).toBe(8750);
    expect(calculerCommission(awa({ taux: 300, base: "facture" }), pieces, mois).ca).toBe(350_000);
  });
});

describe("journaux comptables", () => {
  it("tient chaque opération en partie double", async () => {
    const f = await facturer(100);
    await depot.ajouter("piece.reglee", { pieceId: f.pieceId, client, montant: 200_000, moyen: "banque" });
    await depot.ajouter("vente", {
      lignes: [{ articleId, nom: "Gants", prix: 3500, quantite: 2 }],
      total: 7000,
      paiement: { genre: "comptant", moyen: "especes" },
    });
    await depot.ajouter("depense", { montant: 40_000, motif: "Loyer", moyen: "banque" });
    await depot.ajouter("fonds.mouvement", { montant: 50_000, de: "banque", vers: "especes", motif: "Approvisionnement de la caisse" });
    await depot.ajouter("fiche.creee", {
      registre: "factures_fournisseurs",
      ficheId: nouvelId(),
      pour: [],
      par: null,
      valeurs: { fournisseur: { id: nouvelId(), nom: "Fournisseur" }, reference: "F1", date: jour, montant: 118_000, tva: 18_000 },
    });
    const ecritureId = nouvelId();
    const lignes = [
      { compte: "681", debit: 9000, credit: 0 },
      { compte: "284", debit: 0, credit: 9000 },
    ];
    await depot.ajouter("ecriture.passee", { ecritureId, jour, libelle: "Amortissement", lignes });
    await expect(depot.ajouter("ecriture.passee", { ecritureId: nouvelId(), jour, libelle: "Bancale", lignes: [lignes[0]!, { ...lignes[1]!, credit: 1 }] })).rejects.toThrow("égaux");

    const ecritures = await depot.comptabilite();
    expect(ecritures.every((e) => equilibree(e.lignes))).toBe(true);
    const comptes = balance(ecritures, jour, jour);
    const solde = Object.fromEntries(comptes.map((c) => [c.compte, c.solde]));
    expect(solde).toMatchObject({
      "4111": 413_000 - 200_000,
      "7011": -357_000,
      "4431": -63_000,
      "5711": 57_000,
      "5211": 110_000,
      "585": 0,
      "6011": 100_000,
      "4452": 18_000,
      "4011": -118_000,
      "6222": 40_000,
      "681": 9000,
    });
    expect(comptes.reduce((s, c) => s + c.solde, 0)).toBe(0);
    expect(resultat(comptes)).toEqual({ produits: 357_000, charges: 149_000, resultat: 208_000 });

    const inverse = lignes.map((l) => ({ compte: l.compte, debit: l.credit, credit: l.debit }));
    const contre = { jour, libelle: "Correction", lignes: inverse, contrepasse: ecritureId };
    await depot.ajouter("ecriture.passee", { ecritureId: nouvelId(), ...contre });
    await expect(depot.ajouter("ecriture.passee", { ecritureId: nouvelId(), ...contre })).rejects.toThrow("déjà contre-passée");
  });
});

it("n’ouvre le négoce qu’aux formules et aux métiers qui en ont l’usage", () => {
  const cles = (e: Partial<Entreprise>) => modulesPour(entreprise(e)).map((m) => m.cle);
  const negoce = ["lots", "depots", "revient", "cloture", "creances", "ecritures"];
  const ouverts = (e: Partial<Entreprise>) => cles(e).filter((c) => negoce.includes(c));
  expect(ouverts({}).sort()).toEqual([...negoce].sort());
  expect(ouverts({ taille: "solo" })).toEqual(["lots"]);
  expect(ouverts({ metier: "boutique", taille: "solo" })).toEqual([]);
  expect(ouverts({ metier: "boutique", taille: "equipe" })).toEqual(["cloture"]);
  expect(ouverts({ role: "vendeur" })).toEqual(["cloture"]);
});
