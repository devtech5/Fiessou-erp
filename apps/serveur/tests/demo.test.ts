import { beforeAll, expect, it } from "vitest";

import type { Resultat } from "@fiessou/noyau";

import { creerDemo } from "../src/demo.ts";

const ADRESSE = "https://demo.exemple.ci";
const CODE = "code-de-test-1234";
let app: Awaited<ReturnType<typeof creerDemo>>;

const appeler = (chemin: string, corps?: unknown, cookie = "") =>
  app.request(`${ADRESSE}/api${chemin}`, {
    method: corps === undefined ? "GET" : "POST",
    headers: { cookie, "content-type": "application/json", origin: ADRESSE },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
const cookies = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

beforeAll(async () => {
  app = await creerDemo({ adresse: ADRESSE, code: CODE });
}, 120_000);

it("reste fermée sans le code", async () => {
  expect((await appeler("/demo")).status).toBe(401);
  expect((await appeler("/demo/personnage", { cle: "awa-patron" })).status).toBe(401);
  expect((await appeler("/demo/remise-a-zero", {})).status).toBe(401);
  expect((await appeler("/compte")).status).toBe(401);
  // Seuls les prix de la page publique se lisent sans le code.
  expect(await (await appeler("/offre")).json()).toMatchObject({ formules: { solo: { inclus: 3 } } });
  const annuaire = (await (await appeler("/annuaire")).json()) as Resultat;
  expect(annuaire.total).toBeGreaterThan(12);
  const fiche = await appeler(`/annuaire/${annuaire.cartes[0]!.id}`);
  expect(await fiche.json()).toMatchObject({ acces: "ferme", details: null });
  expect((await appeler(`/annuaire/${annuaire.cartes[0]!.id}/devis`, {})).status).toBe(401);
  expect((await appeler("/demo/code", { code: "mauvais" })).status).toBe(400);
  await expect(creerDemo({ adresse: ADRESSE, code: "court" })).rejects.toThrow("12 caractères");
});

it("ouvre chaque personnage, refuse les inscriptions, et repart à neuf", async () => {
  const entree = await appeler("/demo/code", { code: CODE });
  expect(entree.headers.getSetCookie()[0]).toMatch(/HttpOnly.*Secure/i);
  const porte = cookies(entree);
  const personnages = (await (await appeler("/demo", undefined, porte)).json()) as { cle: string }[];
  expect(personnages.length).toBeGreaterThanOrEqual(6);
  let session = "";
  for (const { cle } of personnages) {
    const r = await appeler("/demo/personnage", { cle }, porte);
    expect(r.status, cle).toBe(200);
    session = `${porte}; ${cookies(r)}`;
    expect((await appeler("/compte", undefined, session)).status, cle).toBe(200);
  }
  const inscription = { name: "X", email: "x@exemple.ci", password: "motdepasse1" };
  expect((await appeler("/auth/sign-up/email", inscription, porte)).status).toBe(403);
  expect((await appeler("/demo/remise-a-zero", {}, porte)).status).toBe(200);
  expect((await appeler("/compte", undefined, session)).status).toBe(401);
}, 120_000);

it("laisse essayer l'inscription, et ne montre ses codes qu'à ce visiteur", async () => {
  const porte = cookies(await appeler("/demo/code", { code: CODE }));
  const essayer = async () => `${porte}; ${cookies(await appeler("/demo/essai", {}, porte))}`;
  const [moi, autre] = [await essayer(), await essayer()];
  expect((await appeler("/auth/inscription/code", { email: "essai@exemple.ci" }, moi)).status).toBe(200);
  const lus = async (cookie: string) => (await (await appeler("/demo/messages", undefined, cookie)).json()) as { texte: string }[];
  const code = (await lus(moi))[0]!.texte.match(/\d{6}/)![0];
  expect(await lus(autre)).toEqual([]);
  expect((await appeler("/auth/inscription/verifier", { email: "essai@exemple.ci", code }, moi)).status).toBe(200);
  // Choisir un personnage ferme l'essai.
  const r = await appeler("/demo/personnage", { cle: "awa-patron" }, moi);
  expect(r.headers.getSetCookie().some((c) => /^fiessou-essai=;.*Max-Age=0/.test(c))).toBe(true);
});
