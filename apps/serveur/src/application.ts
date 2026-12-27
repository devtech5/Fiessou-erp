import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { nouvelId, schemaEnvoi, schemaNouvelleEntreprise, schemaReglages, type Profil } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import * as schema from "./schema.ts";
import { retirerAppareil, traiterEnvoi, versEntreprise } from "./synchro.ts";

export interface Options {
  base: Base;
  /** Adresse publique, par exemple https://app.exemple.ci */
  adresse: string;
  secret: string;
}

const refuser = (status: 400 | 401 | 403 | 409, message: string): never => {
  throw new HTTPException(status, { message });
};

export function creerApplication({ base, adresse, secret }: Options) {
  const auth = betterAuth({
    baseURL: adresse,
    secret,
    database: drizzleAdapter(base, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    // Une caisse peut rester longtemps sans réseau : la session dure 90 jours.
    session: { expiresIn: 90 * 24 * 3600, updateAge: 24 * 3600 },
    telemetry: { enabled: false },
  });

  const lireCorps = async <S extends z.ZodType>(requete: Request, forme: S): Promise<z.infer<S>> => {
    const lu = forme.safeParse(await requete.json().catch(() => null));
    return lu.success ? lu.data : refuser(400, "Demande incomplète ou mal formée");
  };

  const api = new Hono<{ Variables: { utilisateur: { id: string; name: string; email: string } } }>();
  api.use(csrf({ origin: new URL(adresse).origin }));
  api.use(bodyLimit({ maxSize: 2 * 1024 * 1024 }));
  api.use(async (c, suite) => {
    const s = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!s) return refuser(401, "Connectez-vous");
    c.set("utilisateur", s.user);
    await suite();
  });

  const adhesion = async (utilisateurId: string) =>
    (
      await base
        .select({ role: schema.membre.role, entreprise: schema.entreprise })
        .from(schema.membre)
        .innerJoin(schema.entreprise, eq(schema.entreprise.id, schema.membre.entrepriseId))
        .where(eq(schema.membre.utilisateurId, utilisateurId))
    )[0];
  const exigerAdhesion = async (utilisateurId: string) => (await adhesion(utilisateurId)) ?? refuser(409, "Créez d’abord votre commerce");
  const exigerProprietaire = async (utilisateurId: string) => {
    const a = await exigerAdhesion(utilisateurId);
    return a.role === "proprietaire" ? a : refuser(403, "Seul le propriétaire peut faire cela");
  };
  const profil = async (u: { id: string; name: string; email: string }): Promise<Profil> => {
    const a = await adhesion(u.id);
    return { utilisateur: { id: u.id, nom: u.name, email: u.email }, entreprise: a ? versEntreprise(a.entreprise) : null };
  };

  api.get("/moi", async (c) => c.json(await profil(c.var.utilisateur)));

  api.post("/entreprise", async (c) => {
    const donnees = await lireCorps(c.req.raw, schemaNouvelleEntreprise);
    const u = c.var.utilisateur;
    // Un double appui ou une réponse perdue ne crée pas un second commerce.
    if (!(await adhesion(u.id))) {
      await base.transaction(async (tx) => {
        const id = nouvelId();
        await tx.insert(schema.entreprise).values({ id, ...donnees });
        await tx.insert(schema.membre).values({ entrepriseId: id, utilisateurId: u.id, role: "proprietaire" });
      });
    }
    return c.json(await profil(u));
  });

  api.patch("/entreprise", async (c) => {
    const reglages = await lireCorps(c.req.raw, schemaReglages);
    const a = await exigerProprietaire(c.var.utilisateur.id);
    await base.update(schema.entreprise).set(reglages).where(eq(schema.entreprise.id, a.entreprise.id));
    return c.json(await profil(c.var.utilisateur));
  });

  api.post("/synchro", async (c) => {
    const envoi = await lireCorps(c.req.raw, schemaEnvoi);
    const a = await exigerAdhesion(c.var.utilisateur.id);
    return c.json(await traiterEnvoi(base, a.entreprise.id, c.var.utilisateur.id, envoi));
  });

  api.post("/appareils/:id/retirer", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(400, "Appareil inconnu");
    const a = await exigerProprietaire(c.var.utilisateur.id);
    await retirerAppareil(base, a.entreprise.id, id.data);
    return c.json({ ok: true });
  });

  const app = new Hono();
  app.get("/api/sante", (c) => c.json({ ok: true }));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  app.route("/api", api);
  app.onError((erreur, c) => {
    if (erreur instanceof HTTPException) return c.json({ message: erreur.message || "Demande refusée" }, erreur.status);
    console.error(erreur);
    return c.json({ message: "Le serveur a rencontré un problème. Réessayez." }, 500);
  });
  return app;
}
