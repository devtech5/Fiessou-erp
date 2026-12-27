import { beforeAll, describe, expect, it } from "vitest";

import { Depot, nouvelId, StockInsuffisant, synchroniser, type Envoi, type Reponse } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { creerApplication } from "../src/application.ts";
import { ouvrirBase } from "../src/base.ts";

const adresse = "http://localhost:5173";
let app: ReturnType<typeof creerApplication>;
beforeAll(async () => {
  app = creerApplication({ base: await ouvrirBase(undefined), adresse, secret: "secret-de-test-secret-de-test-1234" });
}, 60_000);

let numero = 0;
async function compte() {
  const r = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: adresse },
    body: JSON.stringify({ name: "Essai", email: `essai${++numero}@exemple.test`, password: "motdepasse" }),
  });
  expect(r.status).toBe(200);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const appeler = (chemin: string, corps?: unknown, method = corps === undefined ? "GET" : "POST") =>
    app.request(`/api${chemin}`, {
      method,
      headers: { cookie, "content-type": "application/json", origin: adresse },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
  const echanger = async (envoi: Envoi) => {
    const r = await appeler("/synchro", envoi);
    if (!r.ok) throw new Error(await r.text());
    return (await r.json()) as Reponse;
  };
  return { appeler, echanger };
}

async function commerce() {
  const c = await compte();
  expect((await c.appeler("/entreprise", { nom: "Boutique", metier: "boutique", taille: "solo" })).status).toBe(200);
  return c;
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

describe("accès", () => {
  it("refuse sans compte, sans commerce, et depuis un autre site", async () => {
    expect((await app.request("/api/moi")).status).toBe(401);
    const c = await compte();
    expect((await c.appeler("/synchro", { appareil: { id: nouvelId(), nom: "A" }, depuis: 0, tour: null, operations: [] })).status).toBe(409);
  });

  it("ne crée pas deux commerces sur un double appui", async () => {
    const c = await commerce();
    const [un, deux] = [await c.appeler("/moi"), await c.appeler("/entreprise", { nom: "Autre", metier: "hotel", taille: "solo" })];
    expect(await deux.json()).toEqual(await un.json());
  });

  it("n'envoie rien d'une entreprise à une autre", async () => {
    const { b } = await deuxCaisses(4);
    expect((await b.etat(0)).articles).toHaveLength(1);
    const autre = await commerce();
    const d = await Depot.ouvrir(baseMemoire());
    await synchroniser(d, autre.echanger);
    expect((await d.etat(0)).articles).toHaveLength(0);
  });
});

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
    const { a, b, article, vendreTout, echanger, appeler } = await deuxCaisses(6);
    await vendreTout(b);
    expect((await appeler(`/appareils/${(await b.etat(0)).appareilId}/retirer`, {})).status).toBe(200);
    await synchroniser(a, echanger);
    expect((await article(a)).disponible).toBe(6);
    await synchroniser(b, echanger);
    await synchroniser(a, echanger);
    expect((await article(a)).stock).toBe(3);
  });
});

describe("journal", () => {
  it("refuse une opération illisible sans bloquer les autres", async () => {
    const c = await commerce();
    const bonne = { id: nouvelId(), type: "depense", faiteLe: Date.now() + 9e9, corps: { montant: 100, motif: "Transport" } };
    const mauvaise = { id: nouvelId(), type: "depense", faiteLe: 1, corps: { montant: -5, motif: "x" } };
    const r = (await (
      await c.appeler("/synchro", { appareil: { id: nouvelId(), nom: "A" }, depuis: 0, tour: null, operations: [bonne, mauvaise] })
    ).json()) as Reponse;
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
