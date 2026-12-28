import { expect, it } from "vitest";

import { balance, Depot, ecrituresDe, equilibree, jourDe, nouvelId, SANS_MARQUE } from "../src/index.ts";
import { baseMemoire } from "./aide.ts";

/** Ce que les métiers se doivent les uns aux autres, une fois réunis. */
const ouvrir = async () => {
  const depot = await Depot.ouvrir(baseMemoire());
  await depot.definirEntreprise({
    id: nouvelId(),
    nom: "Point",
    metier: "mobile",
    taille: "entreprise",
    depassement: "bloquer",
    telephone: null,
    adresse: null,
    marque: SANS_MARQUE,
    role: "proprietaire",
    moi: null,
    equipe: [],
  });
  return depot;
};
const guichet = (genre: "depot" | "retrait", montant: number, aValider = false) => ({
  transactionId: nouvelId(),
  genre,
  reseau: "wave" as const,
  montant,
  client: { numero: "+2250700000001" },
  aValider,
});

it("la caisse attend les espèces du mobile money, sans les annulées ni celles en attente", async () => {
  const depot = await ouvrir();
  const attendu = async () => (await depot.etat(0)).caisse.ouverte!.attendu;
  const [avant, tard] = [guichet("depot", 8000), guichet("depot", 70_000, true)];
  await depot.ajouter("mobile.transaction", avant);
  await new Promise((r) => setTimeout(r, 5));
  await depot.ajouter("caisse.ouverte", { sessionId: nouvelId(), fond: 100_000 });
  await depot.ajouter("mobile.transaction", guichet("depot", 25_000));
  await depot.ajouter("mobile.transaction", guichet("retrait", 40_000));
  expect(await attendu()).toBe(85_000);
  const erreur = guichet("depot", 9000);
  await depot.ajouter("mobile.transaction", erreur);
  await depot.ajouter("mobile.annulee", { transactionId: erreur.transactionId, motif: "Erreur" });
  await depot.ajouter("mobile.transaction", tard);
  expect(await attendu()).toBe(85_000);
  await depot.ajouter("mobile.decidee", { transactionId: tard.transactionId, accord: true });
  expect(await attendu()).toBe(155_000);
  // Rendre l'argent d'un dépôt fait avant l'ouverture le sort bien du tiroir d'aujourd'hui.
  await depot.ajouter("mobile.annulee", { transactionId: avant.transactionId, motif: "Erreur" });
  expect(await attendu()).toBe(147_000);
});

it("un écart de caisse n’est pas un solde d’ouverture", async () => {
  const depot = await ouvrir();
  const sessionId = nouvelId();
  await depot.ajouter("caisse.ouverte", { sessionId, fond: 0 });
  const coupures = [{ valeur: 1000 as const, nombre: 1 }];
  await depot.ajouter("caisse.cloturee", { sessionId, fond: 0, attendu: 0, compte: 1000, coupures, encaisse: [], ventes: 0, note: "" });
  expect((await depot.etat(0)).mobile!.ouvert).toBe(false);
  await depot.ajouter("fonds.mouvement", { montant: 5000, de: null, vers: "wave", motif: "Ouverture" });
  expect((await depot.etat(0)).mobile!.ouvert).toBe(true);
});

it("la comptabilité distingue l’argent du client et la commission", async () => {
  const depot = await ouvrir();
  await depot.ajouter("mobile.transaction", guichet("depot", 25_000));
  await depot.ajouter("mobile.transaction", guichet("retrait", 40_000));
  await depot.ajouter("mobile.commission", { reseau: "wave", montant: 1500 });
  const ecritures = await depot.comptabilite();
  const auj = jourDe(Date.now());
  expect(ecritures.every((e) => equilibree(e.lignes))).toBe(true);
  expect(Object.fromEntries(balance(ecritures, auj, auj).map((c) => [c.compte, c.solde]))).toEqual({
    "5711": -15_000,
    "551": 16_500,
    "7072": -1500,
  });
  const soldes = Object.fromEntries((await depot.etat(0)).bureau!.soldes.map((s) => [s.moyen, s.montant]));
  expect(soldes).toMatchObject({ especes: -15_000, wave: 16_500 });
});

it("une course payée est un service vendu, une vente au comptoir une marchandise", () => {
  const s = {
    genre: "ecriture",
    id: nouvelId(),
    le: 0,
    libelle: "x",
    moyen: "Espèces",
    montant: 5000,
    sens: "vente",
    motif: null,
    registre: null,
    charge: null,
  } as const;
  const produit = (type: string) => ecrituresDe({ ...s, type })[0]!.lignes[1]!.compte;
  expect([produit("fiche.encaissee"), produit("vente")]).toEqual(["7061", "7011"]);
});
