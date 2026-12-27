import { describe, expect, it } from "vitest";

import {
  accesPour,
  bilan,
  billetsPour,
  comparerVariantes,
  Depot,
  SANS_MARQUE,
  modulesPour,
  normaliserTelephone,
  nouvelId,
  partPour,
  schemaOperation,
  StockInsuffisant,
  texteTicket,
  versCsv,
  type Entreprise,
  type Reponse,
} from "../src/index.ts";
import { baseMemoire } from "./aide.ts";

const entreprise = {
  id: nouvelId(),
  nom: "Essai",
  metier: "boutique",
  taille: "solo",
  depassement: "bloquer",
  telephone: null,
  adresse: null,
  marque: SANS_MARQUE,
  role: "proprietaire",
  moi: null,
  equipe: [],
} satisfies Entreprise;
const reponse = (r: Partial<Reponse> = {}): Reponse => ({
  recues: [],
  refusees: [],
  operations: [],
  rang: 0,
  reste: false,
  tour: nouvelId(),
  caisse: 1,
  parts: [],
  appareils: [],
  entreprise,
  ...r,
});
const vendre = (articleId: string | null, quantite: number, prix = 1000) => ({
  lignes: [{ articleId, nom: "Sandale", prix, quantite }],
  total: prix * quantite,
  paiement: { genre: "comptant", moyen: "especes" } as const,
});

describe("identifiants", () => {
  it("sont des UUID v7 rangés dans le temps", () => {
    const [a, b] = [nouvelId(1000), nouvelId(2000)];
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
  it("gardent l'ordre dans une même milliseconde", () => {
    const suite = Array.from({ length: 500 }, () => nouvelId(5000));
    expect(suite.toSorted()).toEqual(suite);
  });
});

describe("billets", () => {
  it("propose ce qui couvre le total", () => {
    expect(billetsPour(1500)).toEqual([2000, 5000, 10000]);
    expect(billetsPour(35000)).toEqual([40000]);
  });
});

describe("numéro de téléphone", () => {
  it("accepte un mobile ivoirien, avec ou sans indicatif", () => {
    for (const s of ["07 07 12 34 56", "0707123456", "+225 07 07 12 34 56", "00225 07.07.12.34.56"]) {
      expect(normaliserTelephone(s)).toBe("+2250707123456");
    }
    expect(normaliserTelephone("+33 6 12 34 56 78")).toBe("+33612345678");
  });
  it("refuse un fixe, un ancien numéro à huit chiffres et un numéro incomplet", () => {
    for (const s of ["27 22 12 34 56", "07 12 34 56", "+225 07 07 12", "", "bonjour"]) expect(normaliserTelephone(s)).toBeNull();
  });
});

describe("parts de stock", () => {
  it("partage entre les appareils sans jamais dépasser le stock", () => {
    for (let stock = 0; stock <= 25; stock++) {
      const parts = [0, 0, 0];
      for (let tour = 0; tour < 9; tour++) {
        const i = tour % 3;
        parts[i] = partPour(
          stock,
          parts.filter((_, j) => j !== i),
        );
        expect(parts.reduce((a, b) => a + b)).toBeLessThanOrEqual(stock);
      }
      expect(parts.reduce((a, b) => a + b)).toBe(stock);
    }
  });
  it("donne le dernier article à une seule caisse", () => {
    const premiere = partPour(1, [0]);
    expect(premiere).toBe(1);
    expect(partPour(1, [premiere])).toBe(0);
  });
});

describe("opérations", () => {
  it("refuse un total faux et un montant à virgule", () => {
    const op = (corps: object) => ({ id: nouvelId(), type: "vente", faiteLe: 1, corps });
    expect(schemaOperation.safeParse(op(vendre(null, 2))).success).toBe(true);
    expect(schemaOperation.safeParse(op({ ...vendre(null, 2), total: 1 })).success).toBe(false);
    expect(schemaOperation.safeParse(op(vendre(null, 1, 10.5))).success).toBe(false);
  });
});

describe("pointures et tailles", () => {
  it("se rangent comme dans le rayon", () => {
    expect(["42", "9", "38,5", "38"].sort(comparerVariantes)).toEqual(["9", "38", "38,5", "42"]);
    expect(["XL", "S", "XXL", "M"].sort(comparerVariantes)).toEqual(["S", "M", "XL", "XXL"]);
  });

  it("ont chacune leur stock", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const [modele, p41, p42] = [nouvelId(), nouvelId(), nouvelId()];
    await depot.ajouterTout(
      [p41, p42].flatMap((articleId, i) => [
        {
          type: "article.enregistre",
          corps: { articleId, nom: "Chaussure S3", prix: 25000, retire: false, modele: { id: modele, variante: `4${i + 1}` } },
        } as const,
        { type: "stock.mouvement", corps: { articleId, ecart: 1, motif: "comptage" } } as const,
      ]),
    );
    await depot.ajouter("vente", vendre(p42, 1, 25000));
    const stocks = Object.fromEntries((await depot.etat(0)).articles.map((a) => [a.variante, a.stock]));
    expect(stocks).toEqual({ "41": 1, "42": 0 });
    await expect(depot.ajouter("vente", vendre(p42, 1, 25000))).rejects.toThrow("Chaussure S3, 42");
  });

  it("n'enregistre rien si une seule opération du lot est mauvaise", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const bonne = { type: "depense", corps: { montant: 100, motif: "x" } } as const;
    await expect(depot.ajouterTout([bonne, { type: "depense", corps: { montant: -1, motif: "x" } }])).rejects.toThrow();
    expect((await depot.etat(0)).attente).toBe(0);
  });
});

describe("module Entreprise", () => {
  const cles = (e: Partial<Entreprise>) => modulesPour({ ...entreprise, ...e }).map((m) => m.cle);
  it("ne montre sa complexité qu'à ceux qui en ont besoin", () => {
    expect(cles({ metier: "boutique", taille: "equipe" })).not.toContain("demandes");
    expect(cles({ metier: "bureau", taille: "solo" })).not.toContain("demandes");
    expect(cles({ metier: "bureau", taille: "equipe" })).toContain("demandes");
    expect(cles({ metier: "bureau", taille: "equipe" })).not.toContain("visiteurs");
    expect(cles({ metier: "bureau", taille: "entreprise" })).toContain("visiteurs");
    // Un petit bureau garde un menu court ; un employé ne voit ni achats, ni trésorerie, ni contrats.
    const employe = cles({ metier: "bureau", taille: "entreprise", role: "employe" });
    expect(employe).toEqual(expect.arrayContaining(["demandes", "presences", "conges", "paie", "taches", "courrier", "parametres"]));
    for (const cle of ["achats", "caisse", "contrats", "personnel", "rapports", "journal"]) expect(employe).not.toContain(cle);
    expect(accesPour({ metier: "boutique", taille: "equipe" })).toEqual(["vendeur", "gerant"]);
  });
});

describe("ticket", () => {
  it("se numérote à la suite sur la caisse, sans numéro perdu par une vente refusée", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    await depot.integrer(reponse({ caisse: 3 }));
    const articleId = nouvelId();
    await depot.ajouter("article.enregistre", { articleId, nom: "Gilet", prix: 1000, retire: false });
    await depot.ajouter("stock.mouvement", { articleId, ecart: 2, motif: "entree" });
    const numero = async (id: string) => (await depot.ticket(id))!.numero;
    expect(await numero(await depot.ajouter("vente", vendre(articleId, 1)))).toBe("03-000001");
    await expect(depot.ajouter("vente", vendre(articleId, 5))).rejects.toThrow(StockInsuffisant);
    const id = await depot.ajouter("vente", vendre(articleId, 1));
    expect(await numero(id)).toBe("03-000002");
    const texte = texteTicket((await depot.ticket(id))!, { nom: "Protec", telephone: null, adresse: "Yopougon" });
    expect(texte).toContain("Ticket 03-000002");
    expect(texte).toMatch(/Total : 1.000.F\nEspèces\n/);
  });
});

describe("base d'une ancienne version", () => {
  it("est refaite depuis le journal, sans rien perdre", async () => {
    const base = baseMemoire();
    const depot = await Depot.ouvrir(base);
    await depot.ajouter("vente", vendre(null, 2));
    await base.ecrire("DROP TABLE ecriture");
    await base.ecrire("CREATE TABLE ecriture (ancienne TEXT)");
    await base.ecrire("PRAGMA user_version = 1");
    expect((await (await Depot.ouvrir(base)).etat(0)).jour.encaisse).toBe(2000);
  });
});

describe("dépôt local", () => {
  it("déduit la caisse, les crédits et le stock du journal", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const articleId = nouvelId();
    await depot.ajouter("article.enregistre", { articleId, nom: "Sandale", prix: 1000, retire: false });
    await depot.ajouter("stock.mouvement", { articleId, ecart: 5, motif: "entree" });
    await depot.ajouter("vente", vendre(articleId, 2));
    const rose = { id: nouvelId(), nom: "Rose" };
    await depot.ajouter("client.enregistre", { clientId: rose.id, nom: "Rose", telephone: "+2250707123456", retire: false });
    await depot.ajouter("vente", { ...vendre(articleId, 1), client: rose, paiement: { genre: "credit" } });
    await depot.ajouter("depense", { montant: 500, motif: "Transport" });
    await depot.ajouter("credit.regle", { client: rose, montant: 400, moyen: "wave" });
    const e = await depot.etat(0);
    expect(e.jour.encaisse).toBe(2400);
    expect(e.jour.depense).toBe(500);
    expect(e.clients).toMatchObject([{ nom: "Rose", du: 600 }]);
    expect((await depot.journal({ clientId: rose.id })).map((x) => x.genre)).toEqual(["reglement", "credit"]);
    expect(e.articles[0]).toMatchObject({ stock: 2, disponible: 2, suivi: true });
    expect(e.attente).toBe(7);
  });

  it("bloque au-delà de la part, sauf si on force", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const articleId = nouvelId();
    await depot.ajouter("article.enregistre", { articleId, nom: "Sandale", prix: 1000, retire: false });
    await depot.ajouter("vente", vendre(articleId, 9));
    await depot.ajouter("stock.mouvement", { articleId, ecart: 15, motif: "comptage" });
    await expect(depot.ajouter("vente", vendre(articleId, 7))).rejects.toThrow(StockInsuffisant);
    await depot.ajouter("vente", vendre(articleId, 7), { forcer: true });
    expect((await depot.etat(0)).articles[0]!.stock).toBe(-1);
  });

  it("garde le prix le plus récent, quel que soit l'ordre d'arrivée", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const articleId = nouvelId();
    const op = (faiteLe: number, prix: number, rang: number) =>
      ({
        id: nouvelId(),
        type: "article.enregistre",
        faiteLe,
        corps: { articleId, nom: "A", prix, retire: false, modele: null },
        rang,
        appareilId: nouvelId(),
        auteur: "Awa",
      }) as const;
    await depot.integrer(reponse({ operations: [op(200, 20, 1), op(100, 10, 2)] }));
    expect((await depot.etat(0)).articles[0]!.prix).toBe(20);
  });

  it("annule l'effet d'une opération refusée", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const id = await depot.ajouter("depense", { montant: 500, motif: "Transport" });
    await depot.integrer(reponse({ refusees: [{ id, raison: "non" }] }));
    const e = await depot.etat(0);
    expect([e.jour.depense, e.attente, e.refus.length]).toEqual([0, 0, 1]);
  });

  it("n'accepte qu'une seule activité par dépôt", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    await depot.definirEntreprise(entreprise);
    await expect(depot.definirEntreprise({ ...entreprise, id: nouvelId() })).rejects.toThrow(/autre activité/);
  });

  it("refuse de se déconnecter quand des ventes attendent", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    await depot.ajouter("vente", vendre(null, 1));
    await expect(depot.deconnecter()).rejects.toThrow(/Synchronisez/);
  });
});

describe("rôles", () => {
  const depense = (rang: number) =>
    ({
      id: nouvelId(),
      type: "depense",
      faiteLe: 100,
      corps: { montant: 500, motif: "Salaire", moyen: "especes", personne: null },
      rang,
      appareilId: nouvelId(),
      auteur: "Awa",
    }) as const;

  it("un vendeur vend, mais ne touche ni au stock ni aux dépenses", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    await depot.definirEntreprise({ ...entreprise, role: "vendeur" });
    await depot.ajouter("vente", vendre(null, 1));
    await expect(depot.ajouter("depense", { montant: 500, motif: "Transport" })).rejects.toThrow(/accès/);
    await expect(depot.ajouter("stock.mouvement", { articleId: nouvelId(), ecart: 5, motif: "entree" })).rejects.toThrow(/accès/);
  });

  it("un gérant qui devient vendeur perd les dépenses, et les redemande s'il redevient gérant", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    await depot.definirEntreprise({ ...entreprise, role: "gerant" });
    await depot.integrer(reponse({ operations: [depense(1)], rang: 1, entreprise: { ...entreprise, role: "gerant" } }));
    expect(await depot.journal({})).toHaveLength(1);
    await depot.integrer(reponse({ rang: 1, entreprise: { ...entreprise, role: "vendeur" } }));
    expect(await depot.journal({})).toHaveLength(0);
    expect((await depot.preparerEnvoi(1)).depuis).toBe(1);
    await depot.definirEntreprise({ ...entreprise, role: "gerant" });
    expect((await depot.preparerEnvoi(1)).depuis).toBe(0);
  });
});

describe("comptabilité", () => {
  it("sépare ce qui est encaissé, dépensé et vendu à crédit", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    const [rose, fatou] = [
      { id: nouvelId(), nom: "=Rose" },
      { id: nouvelId(), nom: "Fatou" },
    ];
    await depot.nommer("Téléphone", "Awa");
    await depot.ajouter("vente", vendre(null, 3));
    await depot.ajouter("vente", { ...vendre(null, 2), client: rose, paiement: { genre: "credit" } });
    await depot.ajouter("credit.regle", { client: rose, montant: 500, moyen: "wave" });
    await depot.ajouter("depense", { montant: 800, motif: "Salaire", personne: fatou });
    const journal = await depot.journal({});
    expect(bilan(journal)).toEqual({
      encaisse: 3500,
      depense: 800,
      reste: 2700,
      aCredit: 2000,
      parMoyen: [
        { nom: "Espèces", montant: 3000 },
        { nom: "Wave", montant: 500 },
      ],
      parMotif: [{ nom: "Salaire", montant: 800 }],
    });
    expect((await depot.journal({ personneId: fatou.id }))[0]).toMatchObject({ libelle: "Salaire, Fatou", auteur: "Awa" });
    const csv = versCsv(journal);
    expect(csv).toContain(";'=Rose;");
    expect(csv).toContain(";2000;0;Awa");
    expect(csv).toContain(";800;-800;Awa");
  });

  it("refuse un crédit sans client", async () => {
    const depot = await Depot.ouvrir(baseMemoire());
    await expect(depot.ajouter("vente", { ...vendre(null, 1), paiement: { genre: "credit" } })).rejects.toThrow();
  });
});
