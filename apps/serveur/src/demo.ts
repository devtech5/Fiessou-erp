import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { setTimeout as attendre } from "node:timers/promises";

import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { z } from "zod";

import { creerApplication } from "./application.ts";
import { ouvrirBase } from "./base.ts";
import { semerAnnuaire } from "./exemples/annuaire.ts";
import { semerEntreprise } from "./exemples/entreprise.ts";
import { semerMedical } from "./exemples/medical.ts";
import { semerMobile } from "./exemples/mobile.ts";
import type { Messager } from "./messager.ts";
import { creerPlateau, type Personnage } from "./exemples/plateau.ts";
import { semerRestaurant } from "./exemples/restaurant.ts";
import { semerTransport } from "./exemples/transport.ts";

const CLE = "fiessou-demo";
/** Présent tant que le visiteur essaie l'inscription au lieu de jouer un personnage. */
const ESSAI = "fiessou-essai";
const JOUR = 86_400_000;
/** 3 heures du matin à Abidjan, qui vit à l'heure UTC. */
const jourDeDemo = () => Math.floor((Date.now() - 3 * 3_600_000) / JOUR);

/**
 * La démonstration : des entreprises inventées, dans une base en mémoire.
 *
 * Un code ouvre la porte, puis on choisit un personnage, ou l'on essaie
 * l'inscription et l'achat. Aucun message ne part : l'essai affiche au visiteur
 * ceux qu'il aurait reçus. Remettre à zéro, c'est ouvrir une base neuve :
 * rien de ce qui a été saisi ne reste.
 */
export async function creerDemo({ adresse, code }: { adresse: string; code: string }) {
  if (code.length < 12) throw new Error("DEMO_CODE doit avoir 12 caractères au moins.");
  const COOKIE = { httpOnly: true, secure: adresse.startsWith("https:"), sameSite: "Lax", path: "/", maxAge: 7 * 24 * 3600 } as const;
  // Changent à chaque démarrage : le code est alors redemandé.
  const [secret, jeton] = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const empreinte = (t: string) => createHash("sha256").update(t).digest();
  const pareil = (a: string, b: string) => timingSafeEqual(empreinte(a), empreinte(b));

  const visiteur = new AsyncLocalStorage<string>();
  const messages = new Map<string, { id: string; pour: string; texte: string }[]>();
  const montrer = async (pour: string, texte: string) => {
    const qui = visiteur.getStore();
    if (!qui) return;
    messages.set(qui, [{ id: randomUUID(), pour, texte }, ...(messages.get(qui) ?? [])].slice(0, 5));
    // La mémoire reste petite, même si beaucoup de visiteurs essaient.
    if (messages.size > 200) messages.delete(messages.keys().next().value!);
  };
  const messager: Messager = {
    email: (adresse, objet, texte) => montrer(`E-mail à ${adresse}`, `${objet} : ${texte}`),
    telephone: (numero, texte, canal) => montrer(`${canal === "sms" ? "SMS" : "WhatsApp"} au ${numero}`, texte),
  };

  const ouvrir = async () => {
    const base = await ouvrirBase(undefined);
    const plateau = creerPlateau({ base, adresse, secret });
    const personnages: Personnage[] = [
      ...(await semerRestaurant(plateau)),
      ...(await semerEntreprise(plateau)),
      ...(await semerTransport(plateau)),
      ...(await semerMobile(plateau)),
      ...(await semerMedical(plateau)),
    ];
    await semerAnnuaire(plateau);
    // Le parcours réel, avec toutes ses protections, dans la même base en mémoire.
    const essai = creerApplication({
      base,
      adresse,
      secret,
      messager,
      paiementEssai: true,
      entretien: false,
      // Aucun administrateur : les codes s'affichent, son adresse serait à qui la tape.
      quotaFichiers: 20 * 1024 * 1024,
    });
    const fermer = () => (base as unknown as { $client: { close(): Promise<void> } }).$client.close();
    return { app: plateau.app, essai, personnages, fermer, jour: jourDeDemo() };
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
    setCookie(c, CLE, jeton, COOKIE);
    return c.json({ ok: true });
  });
  // La page publique s'ouvre avant le code.
  app.get("/api/offre", (c) => courante.essai.fetch(c.req.raw));
  // L'annuaire aussi se lit sans code : ses entreprises sont inventées. Y écrire demande d'être entré.
  for (const chemin of ["/api/annuaire", "/api/annuaire/*"])
    app.get(chemin, (c) => (getCookie(c, ESSAI) ? courante.essai : courante.app).fetch(c.req.raw));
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
    deleteCookie(c, ESSAI, { path: "/", secure: COOKIE.secure });
    for (const cookie of cookies) c.header("set-cookie", cookie, { append: true });
    return c.json({ ok: true });
  });
  app.post("/api/demo/remise-a-zero", async (c) => {
    await remettreAZero();
    return c.json({ ok: true });
  });
  app.post("/api/demo/essai", (c) => {
    setCookie(c, ESSAI, randomUUID(), COOKIE);
    return c.json({ ok: true });
  });
  app.get("/api/demo/messages", (c) => c.json(messages.get(getCookie(c, ESSAI) ?? "") ?? []));
  app.all("/api/*", (c, suite) => {
    const qui = getCookie(c, ESSAI);
    return qui ? visiteur.run(qui, () => courante.essai.fetch(c.req.raw)) : suite();
  });
  // Hors de l'essai, on entre par un personnage et seulement ainsi.
  const ferme = (c: Context) => c.json({ message: "Cette étape n’est pas ouverte dans la démonstration." }, 403);
  app.all("/api/auth/*", (c, suite) => (c.req.path === "/api/auth/sign-out" ? suite() : ferme(c)));
  app.post("/api/compte/mot-de-passe", ferme);
  app.all("/api/*", (c) => courante.app.fetch(c.req.raw));
  return app;
}
