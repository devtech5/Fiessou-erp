import { beforeAll, expect, it } from "vitest";

import { nouvelId } from "@fiessou/noyau";

import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true, stockEntier: true });
}, 60_000);

it("cache les coûts et le prix de revient au vendeur, et refuse les siens", async () => {
  const s = await societe(app);
  const vendeur = await s.embaucher("Safi", "vendeur");
  const comptable = await s.embaucher("Hervé", "comptable");
  const articleId = nouvelId();
  await s.depot.ajouter("article.enregistre", { articleId, nom: "Oxymètre", prix: 25_000, retire: false });
  await s.depot.ajouter("article.cout", { articleId, cout: 14_800 });
  await s.depot.ajouter("lot.recu", {
    lotId: nouvelId(),
    articleId,
    nom: "Oxymètre",
    numero: "OX1",
    peremption: null,
    quantite: 9,
    fournisseur: "",
  });
  await s.synchro();

  const recu = await vendeur.envoyer({ appareil: { id: nouvelId(), nom: "Espion" }, depuis: 0, tour: null, operations: [] });
  // Le nombre entier : ces chiffres se suivent parfois dans un identifiant ou une date.
  expect(JSON.stringify(recu)).not.toMatch(/\b14800\b/);
  await vendeur.synchro();
  await comptable.synchro();
  const vu = async (d: typeof s.depot) => (await d.etat(0)).articles.find((a) => a.id === articleId);
  expect(await vu(vendeur.depot)).toMatchObject({ cout: null, stock: 9 });
  expect(await vu(comptable.depot)).toMatchObject({ cout: 14_800 });

  const faiteLe = Date.now();
  const { refusees } = await vendeur.envoyer({
    appareil: { id: nouvelId(), nom: "Espion" },
    depuis: 0,
    tour: null,
    operations: [{ id: nouvelId(faiteLe), type: "article.cout", faiteLe, corps: { articleId, cout: 1 } }],
  });
  expect(refusees).toHaveLength(1);
});

it("montre tout le stock à chaque visiteur des exemples", async () => {
  const s = await societe(app);
  const articleId = nouvelId();
  await s.depot.ajouter("article.enregistre", { articleId, nom: "Gants", prix: 6500, retire: false });
  await s.depot.ajouter("stock.mouvement", { articleId, ecart: 10, motif: "entree" });
  await s.synchro();
  const vendeur = await s.embaucher("Safi", "vendeur");
  expect((await vendeur.depot.etat(0)).articles[0]).toMatchObject({ stock: 10, disponible: 10 });
});
