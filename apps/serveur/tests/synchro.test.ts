import { beforeAll, describe, expect, it } from "vitest";

import { Depot, nouvelId, StockInsuffisant, synchroniser, type Envoi, type Operation } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { compteVerifie, ouvrirApplication, type Application } from "./aide.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

async function commerce() {
  const c = await compteVerifie(app);
  const id = await c.creerActivite();
  return { ...c, id, echanger: (envoi: Envoi) => c.synchro(id, envoi) };
}

const vente = (articleId: string, quantite = 1) => ({
  lignes: [{ articleId, nom: "Sandale", prix: 1000, quantite }],
  total: 1000 * quantite,
  paiement: { genre: "comptant", moyen: "especes" } as const,
});

async function deuxCaisses(stock: number) {
  const c = await commerce();
  const [a, b] = [await Depot.ouvrir(baseMemoire()), await Depot.ouvrir(baseMemoire())];
  const articleId = nouvelId();
  await a.ajouter("article.enregistre", { articleId, nom: "Sandale", prix: 1000, retire: false });
  await a.ajouter("stock.mouvement", { articleId, ecart: stock, motif: "entree" });
  for (const d of [a, b, a, b, a, b]) await synchroniser(d, c.echanger);
  const article = async (d: Depot) => (await d.etat(0)).articles[0]!;
  const vendreTout = async (d: Depot) => {
    let n = 0;
    try {
      for (;;) {
        await d.ajouter("vente", vente(articleId));
        n++;
      }
    } catch (e) {
      expect(e).toBeInstanceOf(StockInsuffisant);
    }
    return n;
  };
  return { ...c, a, b, articleId, article, vendreTout };
}

describe("deux caisses", () => {
  it("coupées l'une de l'autre, elles ne vendent jamais plus que le stock", async () => {
    const { a, b, article, vendreTout, echanger } = await deuxCaisses(6);
    expect([(await article(a)).disponible, (await article(b)).disponible]).toEqual([3, 3]);
    expect((await vendreTout(a)) + (await vendreTout(b))).toBe(6);
    for (const d of [a, b, a]) await synchroniser(d, echanger);
    expect([(await article(a)).stock, (await article(b)).stock]).toEqual([0, 0]);
    expect((await a.etat(0)).jour.encaisse).toBe(6000);
  });

  it("une réponse perdue ne crée ni vente en double, ni stock en double", async () => {
    // Tirage reproductible : ventes, pertes de réponse et synchronisations mélangées.
    let graine = 7;
    const hasard = (n: number) => (graine = (graine * 48271) % 2147483647) % n;
    const { a, b, articleId, article, echanger } = await deuxCaisses(40);
    let vendues = 0;
    for (let i = 0; i < 160; i++) {
      const d = hasard(2) ? a : b;
      const geste = hasard(4);
      if (geste < 2) {
        const ok = await d.ajouter("vente", vente(articleId, 1 + hasard(2))).then(
          async (id) => (await d.etat(0)).jour.ecritures.find((e) => e.id === id)!.montant / 1000,
          () => 0,
        );
        vendues += ok;
      } else {
        await synchroniser(d, async (envoi) => {
          const r = await echanger(envoi);
          if (geste === 2) throw new Error("réponse perdue");
          return r;
        }).catch(() => undefined);
      }
      expect(vendues).toBeLessThanOrEqual(40);
    }
    for (const d of [a, b, a]) await synchroniser(d, echanger);
    expect((await article(a)).stock).toBe(40 - vendues);
    expect((await article(b)).stock).toBe(40 - vendues);
  }, 60_000);

  it("retirer un appareil perdu rend sa part, et ses ventes restent acceptées", async () => {
    const { a, b, id, article, vendreTout, echanger, appeler } = await deuxCaisses(6);
    await vendreTout(b);
    expect((await appeler(`/entreprises/${id}/appareils/${(await b.etat(0)).appareilId}/retirer`, {})).status).toBe(200);
    await synchroniser(a, echanger);
    expect((await article(a)).disponible).toBe(6);
    await synchroniser(b, echanger);
    await synchroniser(a, echanger);
    expect((await article(a)).stock).toBe(3);
  });
});

describe("numéros de caisse", () => {
  it("sont différents, et jamais repris par un autre appareil", async () => {
    const { a, b, id, articleId, echanger, appeler } = await deuxCaisses(6);
    const numero = async (d: Depot) => (await d.ticket(await d.ajouter("vente", vente(articleId), { forcer: true })))!.numero;
    expect([await numero(a), await numero(b)]).toEqual(["01-000001", "02-000001"]);
    await synchroniser(b, echanger);
    await appeler(`/entreprises/${id}/appareils/${(await b.etat(0)).appareilId}/retirer`, {});
    const c = await Depot.ouvrir(baseMemoire());
    await synchroniser(c, echanger);
    await synchroniser(b, echanger);
    expect([await numero(c), await numero(b)]).toEqual(["03-000001", "02-000002"]);
  });
});

describe("journal", () => {
  it("refuse une opération illisible sans bloquer les autres", async () => {
    const c = await commerce();
    const bonne = { id: nouvelId(), type: "depense", faiteLe: Date.now() + 9e9, corps: { montant: 100, motif: "Transport" } };
    const mauvaise = { id: nouvelId(), type: "depense", faiteLe: 1, corps: { montant: -5, motif: "x" } };
    const r = await c.echanger({
      appareil: { id: nouvelId(), nom: "A" },
      depuis: 0,
      tour: null,
      operations: [bonne, mauvaise] as Operation[],
    });
    expect(r.recues).toHaveLength(1);
    expect(r.recues[0]!.faiteLe).toBeLessThanOrEqual(Date.now());
    expect(r.refusees).toHaveLength(1);
  });

  it("rattrape un long journal page par page", async () => {
    const c = await commerce();
    const [a, b] = [await Depot.ouvrir(baseMemoire()), await Depot.ouvrir(baseMemoire())];
    for (let i = 0; i < 620; i++) await a.ajouter("depense", { montant: 1, motif: "x" });
    expect(await synchroniser(a, c.echanger)).toBe(620);
    await synchroniser(b, c.echanger);
    expect((await b.etat(0)).jour.depense).toBe(620);
  }, 60_000);
});
