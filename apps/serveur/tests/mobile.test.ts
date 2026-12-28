import { beforeAll, expect, it } from "vitest";

import { nouvelId, REGLAGES_MOBILE, type Corps } from "@fiessou/noyau";

import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

const transaction = (montant: number, aValider = false): Corps<"mobile.transaction"> => ({
  transactionId: nouvelId(),
  genre: "retrait",
  reseau: "wave",
  montant,
  client: { numero: "+2250700000001" },
  aValider,
});

it("le serveur applique le plafond, une seule décision, et cache la commission à l'agent", async () => {
  const s = await societe(app);
  expect((await s.patron.appeler(`/entreprises/${s.id}`, { metier: "mobile" }, "PATCH")).status).toBe(200);
  const agent = await s.embaucher("Aminata", "vendeur");
  await s.depot.ajouter("mobile.reglages", { ...REGLAGES_MOBILE, plafond: 100_000 });
  await s.depot.ajouter("mobile.commission", { reseau: "wave", montant: 3_000 });

  // L'appareil de l'agent ne connaît pas encore le nouveau plafond : le serveur, si.
  await agent.depot.ajouter("mobile.transaction", transaction(150_000));
  await s.synchro();
  await agent.synchro();
  expect((await agent.depot.etat(0)).refus).toMatchObject([{ raison: expect.stringContaining("plafond") }]);
  expect((await agent.depot.etat(0)).mobile!.transactions).toEqual([]);
  expect((await agent.depot.etat(0)).jour.encaisse).toBe(0);

  const grande = transaction(150_000, true);
  await agent.depot.ajouter("mobile.transaction", grande);
  await agent.synchro();
  await s.synchro();
  const gerant = await s.embaucher("Yves", "gerant");
  // Deux responsables décident hors ligne : la première décision reçue gagne.
  await s.depot.ajouter("mobile.decidee", { transactionId: grande.transactionId, accord: true });
  await gerant.depot.ajouter("mobile.decidee", { transactionId: grande.transactionId, accord: false });
  for (const x of [s, gerant, agent, s]) await x.synchro();
  expect((await gerant.depot.etat(0)).refus).toHaveLength(1);
  for (const x of [s, gerant, agent]) expect((await x.depot.etat(0)).mobile!.transactions).toMatchObject([{ statut: "faite", accordee: true }]);
  // La trésorerie et les réseaux lisent les mêmes soldes.
  const { bureau, mobile } = await s.depot.etat(0);
  expect(mobile!.soldes).toEqual(bureau!.soldes);
  expect(mobile!.soldes!.find((x) => x.moyen === "wave")!.montant).toBe(153_000);
});

it("une boutique ouvre le guichet : le réglage arrive chez son vendeur, qui ne peut pas le changer", async () => {
  const s = await societe(app, { metier: "boutique", taille: "solo" });
  const vendeur = await s.embaucher("Awa", "vendeur");
  expect((await vendeur.depot.etat(0)).mobile).toBeNull();
  expect((await vendeur.appeler(`/entreprises/${s.id}`, { guichet: true }, "PATCH")).status).toBe(403);
  expect((await s.patron.appeler(`/entreprises/${s.id}`, { guichet: true }, "PATCH")).status).toBe(200);
  await vendeur.synchro();
  await vendeur.depot.ajouter("mobile.transaction", transaction(20_000));
  await vendeur.synchro();
  await s.synchro();
  expect((await s.depot.etat(0)).mobile!.transactions).toMatchObject([{ montant: 20_000, statut: "faite" }]);
});
