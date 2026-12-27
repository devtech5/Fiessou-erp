import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { compteVerifie, schemaEnvoi, schemaNouvelleEntreprise, schemaPersonne, schemaReglages, type Compte } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import { creerComptes } from "./comptes.ts";
import type { Messager } from "./messager.ts";
import { enregistrerPersonne, lirePersonnel } from "./personnel.ts";
import * as schema from "./schema.ts";
import { retirerAppareil, traiterEnvoi, versEntreprise } from "./synchro.ts";

export interface Options {
  base: Base;
  /** Adresse publique, par exemple https://app.exemple.ci */
  adresse: string;
  secret: string;
  messager: Messager;
}

type Env = { Variables: { utilisateur: { id: string } } };
type Role = (typeof schema.membre.$inferSelect)["role"];

const refuser = (status: 400 | 401 | 403 | 404, message: string): never => {
  throw new HTTPException(status, { message });
};

export function creerApplication({ base, adresse, secret, messager }: Options) {
  const auth = creerComptes({ base, adresse, secret, messager });

  const lireCorps = async <S extends z.ZodType>(requete: Request, forme: S): Promise<z.infer<S>> => {
    const lu = forme.safeParse(await requete.json().catch(() => null));
    return lu.success ? lu.data : refuser(400, "Demande incomplète ou mal formée");
  };

  const api = new Hono<Env>();
  api.use(csrf({ origin: new URL(adresse).origin }));
  api.use(bodyLimit({ maxSize: 2 * 1024 * 1024 }));
  api.use(async (c, suite) => {
    const s = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!s) return refuser(401, "Connectez-vous");
    c.set("utilisateur", s.user);
    await suite();
  });

  const compte = async (id: string): Promise<Compte> => {
    const [u] = await base.select().from(schema.user).where(eq(schema.user.id, id));
    const activites = await base
      .select({ entreprise: schema.entreprise })
      .from(schema.membre)
      .innerJoin(schema.entreprise, eq(schema.entreprise.id, schema.membre.entrepriseId))
      .where(eq(schema.membre.utilisateurId, id))
      .orderBy(asc(schema.entreprise.creeLe), asc(schema.entreprise.id));
    return {
      id,
      nom: u!.name,
      email: u!.email,
      emailVerifie: u!.emailVerified,
      telephone: u!.phoneNumber,
      telephoneVerifie: u!.phoneNumberVerified,
      entreprises: activites.map((a) => versEntreprise(a.entreprise)),
      personnel: await lirePersonnel(base, id),
    };
  };

  api.get("/compte", async (c) => c.json(await compte(c.var.utilisateur.id)));

  // Au-delà de ce point, l'e-mail et le numéro doivent être vérifiés.
  const exigerVerifie = createMiddleware<Env>(async (c, suite) => {
    const [u] = await base
      .select({ emailVerifie: schema.user.emailVerified, telephoneVerifie: schema.user.phoneNumberVerified })
      .from(schema.user)
      .where(eq(schema.user.id, c.var.utilisateur.id));
    if (!compteVerifie(u!)) return refuser(403, "Vérifiez d’abord votre e-mail et votre numéro");
    await suite();
  });
  api.use("/entreprises/*", exigerVerifie);
  api.use("/personnel/*", exigerVerifie);

  /** Refuse de la même façon une activité inconnue et celle d'un autre compte. */
  const exigerRole = async (utilisateurId: string, entrepriseId: string, ...roles: Role[]) => {
    const connu = z.uuid().safeParse(entrepriseId);
    const [m] = connu.success
      ? await base
          .select({ role: schema.membre.role })
          .from(schema.membre)
          .where(and(eq(schema.membre.utilisateurId, utilisateurId), eq(schema.membre.entrepriseId, connu.data)))
      : [];
    if (!m) return refuser(404, "Activité introuvable");
    if (!roles.includes(m.role)) return refuser(403, "Seul le propriétaire peut faire cela");
  };

  api.put("/entreprises/:id", async (c) => {
    const donnees = await lireCorps(c.req.raw, schemaNouvelleEntreprise);
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(400, "Identifiant mal formé");
    // L'identifiant vient de l'appareil : un double appui ne crée pas deux activités.
    await base.transaction(async (tx) => {
      const [creee] = await tx.insert(schema.entreprise).values({ id: id.data, ...donnees }).onConflictDoNothing().returning();
      if (creee) await tx.insert(schema.membre).values({ entrepriseId: id.data, utilisateurId: c.var.utilisateur.id, role: "proprietaire" });
    });
    await exigerRole(c.var.utilisateur.id, id.data, "proprietaire");
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.patch("/entreprises/:id", async (c) => {
    const reglages = await lireCorps(c.req.raw, schemaReglages);
    await exigerRole(c.var.utilisateur.id, c.req.param("id"), "proprietaire");
    await base.update(schema.entreprise).set(reglages).where(eq(schema.entreprise.id, c.req.param("id")));
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.put("/personnel/:id", async (c) => {
    const fiche = await lireCorps(c.req.raw, schemaPersonne);
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(400, "Identifiant mal formé");
    const refus = await enregistrerPersonne(base, c.var.utilisateur.id, { id: id.data, ...fiche });
    if (refus) return refuser(400, refus);
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.post("/entreprises/:id/synchro", async (c) => {
    const envoi = await lireCorps(c.req.raw, schemaEnvoi);
    await exigerRole(c.var.utilisateur.id, c.req.param("id"), "proprietaire", "vendeur");
    return c.json(await traiterEnvoi(base, c.req.param("id"), c.var.utilisateur.id, envoi));
  });

  api.post("/entreprises/:id/appareils/:appareil/retirer", async (c) => {
    const appareil = z.uuid().safeParse(c.req.param("appareil"));
    if (!appareil.success) return refuser(400, "Appareil inconnu");
    await exigerRole(c.var.utilisateur.id, c.req.param("id"), "proprietaire");
    await retirerAppareil(base, c.req.param("id"), appareil.data);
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
