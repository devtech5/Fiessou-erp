import { asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { APIError } from "better-auth/api";
import { z } from "zod";

import {
  compteVerifie,
  FICHIER_MAX,
  nouvelId,
  schemaEnvoi,
  schemaNouvelleEntreprise,
  schemaPersonne,
  schemaReglages,
  type Compte,
  type Enseigne,
  type Role,
} from "@fiessou/noyau";

import type { Base } from "./base.ts";
import { creerComptes, sansEmail } from "./comptes.ts";
import { lireEquipe, rolesDe, type Equipier, type Place } from "./droits.ts";
import { deposer, lireFichier, QUOTA } from "./fichiers.ts";
import type { Messager } from "./messager.ts";
import { enregistrerPersonne, lirePersonnel } from "./personnel.ts";
import * as schema from "./schema.ts";
import { libererAppareils, retirerAppareil, traiterEnvoi, versEntreprise } from "./synchro.ts";

export interface Options {
  base: Base;
  /** Adresse publique, par exemple https://app.exemple.ci */
  adresse: string;
  secret: string;
  messager: Messager;
  /** Sans limite d'essais de connexion : seulement pour les exemples. */
  sansLimite?: boolean;
  /** Place pour les fichiers de chaque entreprise, en octets. */
  quotaFichiers?: number;
}

type Env = { Variables: { utilisateur: { id: string } } };

const refuser = (status: 400 | 401 | 403 | 404, message: string): never => {
  throw new HTTPException(status, { message });
};

export function creerApplication({ base, adresse, secret, messager, sansLimite, quotaFichiers = QUOTA }: Options) {
  const auth = creerComptes({ base, adresse, secret, messager, sansLimite });

  const lireCorps = async <S extends z.ZodType>(requete: Request, forme: S): Promise<z.infer<S>> => {
    const lu = forme.safeParse(await requete.json().catch(() => null));
    return lu.success ? lu.data : refuser(400, "Demande incomplète ou mal formée");
  };

  const api = new Hono<Env>();
  api.use(csrf({ origin: new URL(adresse).origin }));
  const limites = [bodyLimit({ maxSize: 2 * 1024 * 1024 }), bodyLimit({ maxSize: FICHIER_MAX })] as const;
  api.use((c, suite) => limites[c.req.method === "PUT" && c.req.path.includes("/fichiers/") ? 1 : 0](c, suite));
  api.use(async (c, suite) => {
    const s = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!s) return refuser(401, "Connectez-vous");
    c.set("utilisateur", s.user);
    await suite();
  });

  const compte = async (id: string): Promise<Compte> => {
    const [u] = await base.select().from(schema.user).where(eq(schema.user.id, id));
    const roles = await rolesDe(base, id);
    const activites =
      roles.size === 0
        ? []
        : await base
            .select()
            .from(schema.entreprise)
            .where(inArray(schema.entreprise.id, [...roles.keys()]))
            .orderBy(asc(schema.entreprise.creeLe), asc(schema.entreprise.id));
    const equipes = new Map<string, Equipier[]>();
    for (const e of activites) equipes.set(e.id, await lireEquipe(base, e.id));
    return {
      id,
      nom: u!.name,
      email: sansEmail(u!.email) ? null : u!.email,
      emailVerifie: u!.emailVerified,
      telephone: u!.phoneNumber,
      telephoneVerifie: u!.phoneNumberVerified,
      entreprises: activites.map((e) => versEntreprise(e, roles.get(e.id)!, equipes.get(e.id)!)),
      personnel: await lirePersonnel(base, id),
    };
  };

  api.get("/compte", async (c) => c.json(await compte(c.var.utilisateur.id)));

  /** Un employé entré avec son numéro ajoute un e-mail, puis ce mot de passe, pour ouvrir ses propres activités. */
  api.post("/compte/mot-de-passe", async (c) => {
    const { motDePasse } = await lireCorps(c.req.raw, z.object({ motDePasse: z.string().min(8).max(128) }));
    await auth.api.setPassword({ body: { newPassword: motDePasse }, headers: c.req.raw.headers });
    return c.json(await compte(c.var.utilisateur.id));
  });

  const exigerVerifie = createMiddleware<Env>(async (c, suite) => {
    if (!compteVerifie(await compte(c.var.utilisateur.id))) return refuser(403, "Vérifiez d’abord votre e-mail et votre numéro");
    await suite();
  });
  api.use("/personnel/*", exigerVerifie);

  /** Refuse de la même façon une activité inconnue et celle d'un autre compte. Sans rôle précisé, tout accès convient. */
  const exigerRole = async (utilisateurId: string, entrepriseId: string, ...roles: Role[]): Promise<Place> => {
    const place = (await rolesDe(base, utilisateurId)).get(entrepriseId);
    if (!place) return refuser(404, "Activité introuvable");
    if (roles.length > 0 && !roles.includes(place.role)) return refuser(403, "Seul le propriétaire peut faire cela");
    return place;
  };

  api.put("/entreprises/:id", exigerVerifie, async (c) => {
    const donnees = await lireCorps(c.req.raw, schemaNouvelleEntreprise);
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(400, "Identifiant mal formé");
    // L'identifiant vient de l'appareil : un double appui ne crée pas deux activités.
    await base.transaction(async (tx) => {
      const [creee] = await tx
        .insert(schema.entreprise)
        .values({ id: id.data, ...donnees })
        .onConflictDoNothing()
        .returning();
      if (creee) await tx.insert(schema.membre).values({ entrepriseId: id.data, utilisateurId: c.var.utilisateur.id });
    });
    await exigerRole(c.var.utilisateur.id, id.data, "proprietaire");
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.patch("/entreprises/:id", async (c) => {
    const { logo, ...reglages } = await lireCorps(c.req.raw, schemaReglages);
    const entrepriseId = c.req.param("id");
    await exigerRole(c.var.utilisateur.id, entrepriseId, "proprietaire");
    await base.transaction(async (tx) => {
      if (logo === null) await tx.delete(schema.logo).where(eq(schema.logo.entrepriseId, entrepriseId));
      else if (logo)
        await tx
          .insert(schema.logo)
          .values({ entrepriseId, image: logo })
          .onConflictDoUpdate({ target: schema.logo.entrepriseId, set: { image: logo } });
      const version = logo === undefined ? {} : { logo: logo && nouvelId() };
      await tx
        .update(schema.entreprise)
        .set({ ...reglages, ...version })
        .where(eq(schema.entreprise.id, entrepriseId));
    });
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.put("/personnel/:id", async (c) => {
    const fiche = await lireCorps(c.req.raw, schemaPersonne);
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(400, "Identifiant mal formé");
    const refus = await enregistrerPersonne(base, c.var.utilisateur.id, { id: id.data, ...fiche });
    if (refus) return refuser(400, refus);
    const a = await compte(c.var.utilisateur.id);
    for (const e of a.entreprises) if (e.role === "proprietaire") await libererAppareils(base, e.id);
    return c.json(a);
  });

  api.post("/entreprises/:id/synchro", async (c) => {
    const envoi = await lireCorps(c.req.raw, schemaEnvoi);
    const place = await exigerRole(c.var.utilisateur.id, c.req.param("id"));
    return c.json(await traiterEnvoi(base, c.req.param("id"), { id: c.var.utilisateur.id, ...place }, envoi));
  });

  api.put("/entreprises/:id/fichiers/:fichier", async (c) => {
    await exigerRole(c.var.utilisateur.id, c.req.param("id"));
    const id = z.uuid().safeParse(c.req.param("fichier"));
    const nom = z.string().trim().min(1).max(200).safeParse(c.req.query("nom"));
    if (!id.success || !nom.success) return refuser(400, "Fichier mal formé");
    const depose = await deposer(base, {
      entrepriseId: c.req.param("id"),
      id: id.data,
      utilisateurId: c.var.utilisateur.id,
      nom: nom.data,
      contenu: Buffer.from(await c.req.arrayBuffer()),
      quota: quotaFichiers,
    });
    return typeof depose === "string" ? refuser(400, depose) : c.json(depose);
  });

  api.get("/entreprises/:id/fichiers/:fichier", async (c) => {
    const { role, moi } = await exigerRole(c.var.utilisateur.id, c.req.param("id"));
    const id = z.uuid().safeParse(c.req.param("fichier"));
    const f = id.success ? await lireFichier(base, c.req.param("id"), id.data, { role, personneId: moi?.id ?? null }) : null;
    if (!f) return refuser(404, "Fichier introuvable");
    // Seuls un PDF et une image s'ouvrent dans le navigateur ; le reste se télécharge.
    const affichable = f.type === "application/pdf" || f.type.startsWith("image/");
    return c.body(new Uint8Array(f.contenu), 200, {
      "content-type": f.type,
      "content-disposition": `${affichable ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.nom).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:",
      "cache-control": "private, no-store",
    });
  });

  api.post("/entreprises/:id/appareils/:appareil/retirer", async (c) => {
    const appareil = z.uuid().safeParse(c.req.param("appareil"));
    if (!appareil.success) return refuser(400, "Appareil inconnu");
    const { role } = await exigerRole(c.var.utilisateur.id, c.req.param("id"));
    // Un employé qui se déconnecte rend le stock réservé à son propre appareil, et seulement celui-là.
    await retirerAppareil(base, c.req.param("id"), appareil.data, role === "proprietaire" ? undefined : c.var.utilisateur.id);
    return c.json({ ok: true });
  });

  const app = new Hono();
  app.get("/api/sante", (c) => c.json({ ok: true }));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  /**
   * L'enseigne d'une entreprise, avant la connexion : le lien d'invitation porte
   * son identifiant, impossible à deviner. Rien ici ne dépend d'un e-mail ou d'un
   * numéro saisi, donc personne ne peut s'en servir pour savoir qui a un compte.
   */
  app.get("/api/enseignes/:id", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    const { nom, slogan, couleur, accent } = schema.entreprise;
    const [e] = id.success
      ? await base
          .select({ id: schema.entreprise.id, nom, slogan, couleur, accent, logo: schema.logo.image })
          .from(schema.entreprise)
          .leftJoin(schema.logo, eq(schema.logo.entrepriseId, schema.entreprise.id))
          .where(eq(schema.entreprise.id, id.data))
      : [];
    return e ? c.json(e satisfies Enseigne) : refuser(404, "Entreprise introuvable");
  });
  app.route("/api", api);
  app.onError((erreur, c) => {
    if (erreur instanceof APIError) return c.json(erreur.body ?? {}, erreur.statusCode as 400);
    if (erreur instanceof HTTPException) return c.json({ message: erreur.message || "Demande refusée" }, erreur.status);
    console.error(erreur);
    return c.json({ message: "Le serveur a rencontré un problème. Réessayez." }, 500);
  });
  return app;
}
