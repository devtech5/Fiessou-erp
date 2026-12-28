import { describe, expect, it } from "vitest";

import { Depot, jourDe, modulesPour, nouvelId, pointMobile, REGLAGES_MOBILE, SANS_MARQUE, schemaOperation, type Corps, type Entreprise } from "../src/index.ts";
import { baseMemoire } from "./aide.ts";

const entreprise = (partie: Partial<Entreprise> = {}): Entreprise => ({
  id: nouvelId(),
  nom: "Point",
  metier: "mobile",
  taille: "solo",
  depassement: "bloquer",
  telephone: null,
  adresse: null,
  marque: SANS_MARQUE,
  role: "proprietaire",
  moi: null,
  equipe: [],
  ...partie,
});
const ouvrir = async (partie?: Partial<Entreprise>) => {
  const depot = await Depot.ouvrir(baseMemoire());
  await depot.definirEntreprise(entreprise(partie));
  return depot;
};
const transaction = (partie: Partial<Corps<"mobile.transaction">> = {}): Corps<"mobile.transaction"> => ({
  transactionId: nouvelId(),
  genre: "depot",
  reseau: "wave",
  montant: 25_000,
  client: { numero: "+2250700000001" },
  ...partie,
});
const soldes = async (depot: Depot) =>
  Object.fromEntries((await depot.etat(0)).mobile!.soldes!.filter((s) => s.montant !== 0).map((s) => [s.moyen, s.montant]));

describe("mobile money", () => {
  it("un dépôt et un retrait déplacent l'argent du client sans toucher aux recettes", async () => {
    const depot = await ouvrir();
    await depot.ajouter("fonds.mouvement", { montant: 100_000, de: null, vers: "especes", motif: "Ouverture" });
    await depot.ajouter("fonds.mouvement", { montant: 200_000, de: null, vers: "wave", motif: "Ouverture" });
    await depot.ajouter("mobile.transaction", transaction());
    await depot.ajouter("mobile.transaction", transaction({ genre: "retrait", montant: 40_000 }));
    expect(await soldes(depot)).toEqual({ especes: 85_000, wave: 215_000 });
    expect((await depot.etat(0)).jour.encaisse).toBe(0);
    await depot.ajouter("mobile.commission", { reseau: "wave", montant: 1_500 });
    expect(await soldes(depot)).toEqual({ especes: 85_000, wave: 216_500 });
    expect((await depot.etat(0)).jour).toMatchObject({ encaisse: 1_500, ecritures: [{ genre: "commission", moyen: "Wave" }] });
  });

  it("une annulation rend les soldes, une seule fois", async () => {
    const depot = await ouvrir();
    const t = transaction();
    await depot.ajouter("mobile.transaction", t);
    const annuler = () => depot.ajouter("mobile.annulee", { transactionId: t.transactionId, motif: "Erreur de numéro" });
    await annuler();
    await expect(annuler()).rejects.toThrow("déjà annulée");
    expect(await soldes(depot)).toEqual({});
    expect((await depot.etat(0)).mobile!.transactions).toMatchObject([{ statut: "annulee", motif: "Erreur de numéro" }]);
  });

  it("au-dessus du plafond, l'agent attend l'accord et ne voit pas les soldes", async () => {
    const agent = await ouvrir({ role: "vendeur" });
    await expect(agent.ajouter("mobile.transaction", transaction({ montant: 500_001 }))).rejects.toThrow("accord");
    await agent.ajouter("mobile.transaction", transaction({ montant: 500_001, aValider: true }));
    await expect(agent.ajouter("mobile.commission", { reseau: "wave", montant: 1 })).rejects.toThrow("accès");
    expect((await agent.etat(0)).mobile).toMatchObject({ soldes: null, transactions: [{ statut: "attente" }] });
  });

  it("une transaction en attente ne compte qu'une fois accordée", async () => {
    const depot = await ouvrir();
    const [oui, non] = [transaction({ aValider: true }), transaction({ aValider: true })];
    for (const t of [oui, non]) await depot.ajouter("mobile.transaction", t);
    expect(await soldes(depot)).toEqual({});
    await depot.ajouter("mobile.decidee", { transactionId: oui.transactionId, accord: true });
    await depot.ajouter("mobile.decidee", { transactionId: non.transactionId, accord: false });
    await expect(depot.ajouter("mobile.decidee", { transactionId: non.transactionId, accord: true })).rejects.toThrow("déjà prise");
    await expect(depot.ajouter("mobile.annulee", { transactionId: non.transactionId, motif: "x" })).rejects.toThrow("refusée");
    expect(await soldes(depot)).toEqual({ especes: 25_000, wave: -25_000 });
  });

  it("fait le point par réseau et par agent, et estime la commission en francs entiers", async () => {
    const depot = await ouvrir();
    await depot.nommer("Téléphone", "Aminata");
    const annulee = transaction({ montant: 9_000 });
    for (const t of [transaction({ montant: 333 }), transaction({ genre: "retrait", montant: 1_000, reseau: "mtn" }), annulee])
      await depot.ajouter("mobile.transaction", t);
    await depot.ajouter("mobile.annulee", { transactionId: annulee.transactionId, motif: "Erreur" });
    const reglages = { ...REGLAGES_MOBILE, reseaux: { ...REGLAGES_MOBILE.reseaux, wave: { actif: true, compte: "", taux: 50 } } };
    const point = pointMobile(await depot.transactions({ debut: 0 }), reglages, jourDe);
    expect(point).toMatchObject({ nombre: 2, montant: 1_333, commission: 1, parAgent: [{ nom: "Aminata", nombre: 2 }] });
    expect(point.parReseau.map((v) => v.nom)).toEqual(["MTN MoMo", "Wave"]);
  });

  it("exige un numéro mobile, sauf pour une facture", () => {
    const lire = (corps: unknown) => schemaOperation.safeParse({ id: nouvelId(), faiteLe: 1, type: "mobile.transaction", corps }).success;
    expect(lire(transaction({ client: { numero: "0700" } }))).toBe(false);
    expect(lire(transaction({ genre: "facture", client: { numero: "Contrat 12" } }))).toBe(true);
  });

  it("une boutique ouvre le guichet dans ses réglages, sans perdre l'historique en le fermant", async () => {
    const siens = (e: Partial<Entreprise>) => modulesPour(entreprise({ metier: "boutique", ...e })).map((m) => m.cle);
    expect(siens({})).not.toContain("mobile");
    expect(siens({ guichet: true })).toEqual(expect.arrayContaining(["mobile", "reseaux", "point", "vendre", "articles"]));
    expect(siens({ guichet: true, role: "vendeur" })).not.toContain("reseaux");
    expect(siens({ guichet: true, metier: "restaurant" })).not.toContain("mobile");

    const boutique = entreprise({ metier: "boutique", guichet: true });
    const depot = await Depot.ouvrir(baseMemoire());
    await depot.definirEntreprise(boutique);
    await depot.ajouter("mobile.transaction", transaction());
    await depot.definirEntreprise({ ...boutique, guichet: false });
    expect((await depot.etat(0)).mobile).toBeNull();
    await depot.definirEntreprise(boutique);
    expect((await depot.etat(0)).mobile!.transactions).toHaveLength(1);
  });
});
