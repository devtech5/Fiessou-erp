import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { setTimeout as attendre } from "node:timers/promises";

import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { z } from "zod";

import { ouvrirBase } from "./base.ts";
import { semerEntreprise } from "./exemples/entreprise.ts";
import { creerPlateau, type Personnage } from "./exemples/plateau.ts";
import { semerRestaurant } from "./exemples/restaurant.ts";

const CLE = "fiessou-demo";
const JOUR = 86_400_000;
/** 3 heures du matin à Abidjan, qui vit à l'heure UTC. */
const jourDeDemo = () => Math.floor((Date.now() - 3 * 3_600_000) / JOUR);

/**
 * La démonstration : des entreprises inventées, dans une base en mémoire.
 *
 * Un code ouvre la porte, puis on choisit un personnage. Aucun compte ne se
 * crée et aucun message ne part. Remettre à zéro, c'est ouvrir une base neuve :
 * rien de ce qui a été saisi ne reste.
 */
export async function creerDemo({ adresse, code }: { adresse: string; code: string }) {
  if (code.length < 12) throw new Error("DEMO_CODE doit avoir 12 caractères au moins.");
  // Changent à chaque démarrage : le code est alors redemandé.
  const [secret, jeton] = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const empreinte = (t: string) => createHash("sha256").update(t).digest();
  const pareil = (a: string, b: string) => timingSafeEqual(empreinte(a), empreinte(b));

  const ouvrir = async () => {
    const base = await ouvrirBase(undefined);
    const plateau = creerPlateau({ base, adresse, secret });
    const personnages: Personnage[] = [...(await semerRestaurant(plateau)), ...(await semerEntreprise(plateau))];
    const fermer = () => (base as unknown as { $client: { close(): Promise<void> } }).$client.close();
    return { app: plateau.app, personnages, fermer, jour: jourDeDemo() };
  };
  let courante = await ouvrir();
  let enCours: Promise<void> | null = null;
  const remettreAZero = () =>
    (enCours ??= (async () => {
      const ancienne = courante;
      courante = await ouvrir();
      // Une demande en cours sur l'ancienne base a le temps de finir.
      setTimeout(() => void ancienne.fermer().catch(() => undefined), 10_000).unref();
    })().finally(() => (enCours = null)));
  setInterval(() => courante.jour !== jourDeDemo() && void remettreAZero().catch(console.error), 600_000).unref();

  const app = new Hono();
  app.use(async (c, suite) => {
    await suite();
    c.header("x-robots-tag", "noindex, nofollow");
  });
  app.get("/api/sante", (c) => c.json({ ok: true }));
  app.use("/api/*", csrf({ origin: new URL(adresse).origin }));
  app.use("/api/demo/*", bodyLimit({ maxSize: 1024 }));
  app.post("/api/demo/code", async (c) => {
    const lu = z.object({ code: z.string().max(200) }).safeParse(await c.req.json().catch(() => null));
    if (!lu.success || !pareil(lu.data.code.trim().toLowerCase(), code.toLowerCase())) {
      await attendre(1000);
      return c.json({ message: "Ce n’est pas le bon code." }, 400);
    }
    setCookie(c, CLE, jeton, { httpOnly: true, secure: adresse.startsWith("https:"), sameSite: "Lax", path: "/", maxAge: 7 * 24 * 3600 });
    return c.json({ ok: true });
  });
  app.use("/api/*", async (c, suite) => {
    if (!pareil(getCookie(c, CLE) ?? "", jeton)) return c.json({ message: "Entrez le code de la démonstration" }, 401);
    await suite();
  });
  app.get("/api/demo", (c) => c.json(courante.personnages.map(({ entrer: _, ...p }) => p)));
  app.post("/api/demo/personnage", async (c) => {
    const { cle } = (await c.req.json().catch(() => ({}))) as { cle?: unknown };
    const p = courante.personnages.find((x) => x.cle === cle);
    if (!p) return c.json({ message: "Ce personnage n’existe pas." }, 400);
    const cookies = await p.entrer().catch(() => null);
    // Son accès a pu être retiré pendant un essai.
    if (!cookies) return c.json({ message: "Cette personne n’a plus d’accès. Remettez les exemples à zéro." }, 409);
    for (const cookie of cookies) c.header("set-cookie", cookie, { append: true });
    return c.json({ ok: true });
  });
  app.post("/api/demo/remise-a-zero", async (c) => {
    await remettreAZero();
    return c.json({ ok: true });
  });
  // On entre par un personnage, et seulement ainsi : ni inscription, ni code, ni mot de passe à changer.
  const ferme = (c: Context) => c.json({ message: "Cette étape n’est pas ouverte dans la démonstration." }, 403);
  app.all("/api/auth/*", (c, suite) => (c.req.path === "/api/auth/sign-out" ? suite() : ferme(c)));
  app.post("/api/compte/mot-de-passe", ferme);
  app.all("/api/*", (c) => courante.app.fetch(c.req.raw));
  return app;
}
