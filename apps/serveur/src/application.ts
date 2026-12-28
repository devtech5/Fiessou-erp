import { asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { APIError } from "better-auth/api";
import { z } from "zod";

import {
  aVerifier,
  compteVerifie,
  FICHIER_MAX,
  jugerMotDePasse,
  lireCodeLicence,
  nouvelId,
  schemaCommande,
  schemaEnvoi,
  schemaNouvelleEntreprise,
  schemaOffre,
  schemaPersonne,
  schemaReglages,
  type Compte,
  type Enseigne,
  type Role,
} from "@fiessou/noyau";

import { creerAnnuaire, devisEnAttente } from "./annuaire.ts";
import type { Base } from "./base.ts";
import { creerComptes, OUVERTES } from "./comptes.ts";
import { lireEquipe, type Equipier, type Place } from "./droits.ts";
import { deposer, lireFichier, QUOTA } from "./fichiers.ts";
import { creerLicences } from "./licences.ts";
import type { Messager } from "./messager.ts";
import { enregistrerPersonne, lirePersonnel } from "./personnel.ts";
import * as schema from "./schema.ts";
import { creerCles } from "./securite/cles.ts";
import { nouveauJeton } from "./securite/coffre.ts";
import { HEURE } from "./securite/essais.ts";
import { creerGardien, refus, sansEmail, type Utilisateur } from "./securite/gardien.ts";
import { routesSecurite, type EnvSession } from "./securite/routes.ts";
import { libererAppareils, retirerAppareil, traiterEnvoi, versEntreprise } from "./synchro.ts";

export interface Options {
  base: Base;
  /** Adresse publique, par exemple https://app.exemple.ci */
  adresse: string;
  secret: string;
  messager: Messager;
  /** Pour les entreprises d'exemple : ni double facteur, ni appareil à autoriser, ni limite d'essais. */
  exemple?: boolean;
  /** Démonstration : chaque visiteur voit tout le stock, au lieu d'en recevoir une part de plus en plus petite. */
  stockEntier?: boolean;
  /** Tant que le mobile money n'est pas relié : le client simule son paiement. Jamais en production. */
  paiementEssai?: boolean;
  /** Rappels et ménage, chaque heure. Inutiles aux exemples et à la démonstration. */
  entretien?: boolean;
  /** Adresses des administrateurs de Fiessou : prix et paiements reçus. */
  administrateurs?: readonly string[];
  /** Place pour les fichiers de chaque entreprise, en octets. */
  quotaFichiers?: number;
}

type Env = EnvSession;

const refuser = (status: 400 | 401 | 403 | 404, message: string): never => {
  throw new HTTPException(status, { message });
};

export function creerApplication({ base, adresse, secret, messager, exemple = false, stockEntier = false, paiementEssai = false, entretien = !exemple, administrateurs = [], quotaFichiers = QUOTA }: Options) {
  const gardien = creerGardien({ base, secret, messager, exemple });
  const licences = creerLicences({ base, messager, exemple, essai: paiementEssai });
  const cles = creerCles(gardien, adresse);
  const auth = creerComptes({ adresse, secret, gardien, cles });
  const annuaire = creerAnnuaire({
    base,
    adresse,
    messager,
    exemple,
    places: gardien.places,
    visiteur: async (headers) => {
      const s = await auth.api.getSession({ headers });
      const utilisateur = s && (await gardien.lire(s.user.id));
      const [session] = s ? await base.select().from(schema.session).where(eq(schema.session.id, s.session.id)) : [];
      return utilisateur && session ? { utilisateur, bloque: (await gardien.blocageDe(utilisateur, session)) !== null } : null;
    },
  });
  if (entretien)
    setInterval(() => {
      void gardien.entretenir().catch(console.error);
      void licences.rappeler().catch(console.error);
    }, HEURE).unref();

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
    const u = s && (await gardien.lire(s.user.id));
    const [session] = s ? await base.select().from(schema.session).where(eq(schema.session.id, s.session.id)) : [];
    if (!u || !session) return refuser(401, "Connectez-vous");
    c.set("utilisateur", u);
    c.set("session", session);
    await suite();
  });
  api.route(
    "/securite",
    routesSecurite(gardien, cles, {
      hacher: async (m) => (await auth.$context).password.hash(m),
      verifier: async (d) => (await auth.$context).password.verify(d),
    }),
  );
  // Après cette ligne, plus rien ne répond à une session dont il manque une preuve.
  api.use(async (c, suite) => {
    const blocage = await gardien.blocageDe(c.var.utilisateur, c.var.session);
    if (blocage) throw refus(403, "Terminez d’abord la connexion.", "SESSION_BLOQUEE");
    await suite();
  });

  const estAdministrateur = (u: Utilisateur) =>
    !exemple && u.emailVerified && gardien.niveau(u) === "vert" && administrateurs.includes(u.email.toLowerCase());

  const compte = async (id: string): Promise<Compte> => {
    const u = (await gardien.lire(id))!;
    const roles = await gardien.places(u);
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
    const periodes = await licences.lirePeriodes(base, [...equipes.keys()]);
    const devis = await devisEnAttente(base, [...equipes.keys()]);
    return {
      id,
      nom: u.name,
      email: sansEmail(u.email) ? null : u.email,
      emailVerifie: u.emailVerified,
      telephone: u.phoneNumber,
      telephoneVerifie: u.phoneNumberVerified,
      niveau: gardien.niveau(u),
      entreprises: activites.map((e) => versEntreprise(e, roles.get(e.id)!, equipes.get(e.id)!, licences, periodes.get(e.id)!, devis.get(e.id))),
      personnel: await lirePersonnel(base, id),
      appareilsEnAttente: await gardien.appareilsEnAttente(id),
      ...(estAdministrateur(u) && { admin: true }),
    };
  };

  api.get("/compte", async (c) => c.json(await compte(c.var.utilisateur.id)));

  /** Un employé entré avec son numéro ajoute un e-mail, puis ce mot de passe, pour ouvrir ses propres activités. */
  api.post("/compte/mot-de-passe", async (c) => {
    const { motDePasse } = await lireCorps(c.req.raw, z.object({ motDePasse: z.string().max(200) }));
    const { name, email, protegeLe } = c.var.utilisateur;
    const raison = jugerMotDePasse(motDePasse, { nom: name, email });
    if (raison) return refuser(400, raison);
    if (protegeLe) gardien.exigerPreuve(c.var.session);
    await auth.api.setPassword({ body: { newPassword: motDePasse }, headers: c.req.raw.headers });
    return c.json(await compte(c.var.utilisateur.id));
  });

  const exigerVerifie = createMiddleware<Env>(async (c, suite) => {
    if (!compteVerifie(await compte(c.var.utilisateur.id))) return refuser(403, "Vérifiez d’abord votre e-mail et votre numéro");
    await suite();
  });
  api.use("/personnel/*", exigerVerifie);

  /** Refuse de la même façon une activité inconnue et celle d'un autre compte. Sans rôle précisé, tout accès convient. */
  const exigerRole = async (utilisateur: Utilisateur, entrepriseId: string, ...roles: Role[]): Promise<Place> => {
    const place = (await gardien.places(utilisateur)).get(entrepriseId);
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
    await exigerRole(c.var.utilisateur, id.data, "proprietaire");
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.patch("/entreprises/:id", async (c) => {
    const { logo, ...reglages } = await lireCorps(c.req.raw, schemaReglages);
    const entrepriseId = c.req.param("id");
    await exigerRole(c.var.utilisateur, entrepriseId, "proprietaire");
    if (reglages.taille && !exemple && (await licences.periodesDe(base, entrepriseId)).length > 0)
      return refuser(400, "La formule se change dans Licence");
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
    const refus = await enregistrerPersonne(base, c.var.utilisateur.id, { id: id.data, ...fiche }, licences);
    if (refus) return refuser(400, refus);
    const a = await compte(c.var.utilisateur.id);
    for (const e of a.entreprises) if (e.role === "proprietaire") await libererAppareils(base, e.id);
    return c.json(a);
  });

  /** Un lien pour une seule personne et un seul téléphone, valable 24 heures. Le patron l'envoie lui-même. */
  api.post("/personnel/:id/invitation", async (c) => {
    const fiche = (await lirePersonnel(base, c.var.utilisateur.id)).find((p) => p.id === c.req.param("id"));
    if (!fiche) return refuser(404, "Fiche introuvable");
    if (!fiche.telephone || !fiche.affectations.some((a) => a.acces)) return refuser(400, "Donnez d’abord un accès et un numéro à cette personne");
    const jeton = nouveauJeton();
    await gardien.inviter(fiche.id, jeton);
    return c.json({ jeton });
  });
  api.post("/appareils/:id", exigerVerifie, async (c) => {
    const { accepter } = await lireCorps(c.req.raw, z.object({ accepter: z.boolean() }));
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(404, "Appareil introuvable");
    await gardien.deciderAppareil(c.var.utilisateur.id, id.data, accepter);
    return c.json(await compte(c.var.utilisateur.id));
  });

  api.post("/entreprises/:id/synchro", async (c) => {
    const envoi = await lireCorps(c.req.raw, schemaEnvoi);
    const place = await exigerRole(c.var.utilisateur, c.req.param("id"));
    return c.json(await traiterEnvoi(base, c.req.param("id"), { id: c.var.utilisateur.id, ...place }, envoi, licences, stockEntier));
  });

  /* ---------- Licence : le propriétaire seul, une fois son compte protégé. ---------- */

  /* ---------- Annuaire : la page publique, et les demandes de devis reçues ---------- */

  const RECOIT: Role[] = ["proprietaire", "gerant", "vendeur"];
  api.get("/entreprises/:id/annuaire", async (c) => {
    await exigerRole(c.var.utilisateur, c.req.param("id"), ...RECOIT);
    return c.json({ page: await annuaire.lirePage(c.req.param("id")), demandes: await annuaire.recues(c.req.param("id")) });
  });
  api.put("/entreprises/:id/annuaire", exigerVerifie, async (c) => {
    await exigerRole(c.var.utilisateur, c.req.param("id"), "proprietaire");
    return c.json(await annuaire.enregistrerPage(c.req.param("id"), c.req.raw));
  });
  api.post("/entreprises/:id/devis/:demande", async (c) => {
    await exigerRole(c.var.utilisateur, c.req.param("id"), ...RECOIT);
    return c.json(await annuaire.repondre(c.req.param("id"), c.var.utilisateur, c.req.param("demande"), c.req.raw));
  });

  api.get("/entreprises/:id/licence", async (c) => {
    await exigerRole(c.var.utilisateur, c.req.param("id"), "proprietaire");
    return c.json(await licences.lire(c.req.param("id")));
  });
  const exigerVert = createMiddleware<Env>(async (c, suite) => {
    if (gardien.niveau(c.var.utilisateur) !== "vert")
      return refuser(403, "Veuillez sécuriser votre compte pour pouvoir effectuer un abonnement.");
    await suite();
  });
  api.post("/entreprises/:id/licence/commandes", exigerVert, async (c) => {
    const demande = await lireCorps(c.req.raw, schemaCommande);
    await exigerRole(c.var.utilisateur, c.req.param("id"), "proprietaire");
    await licences.commander(c.var.utilisateur, c.req.param("id"), demande);
    return c.json(await licences.lire(c.req.param("id")));
  });
  api.post("/entreprises/:id/licence/commandes/:commande/:geste{annuler|payer-essai}", exigerVert, async (c) => {
    const { id, commande, geste } = c.req.param();
    await exigerRole(c.var.utilisateur, id, "proprietaire");
    const connue = (await licences.lire(id)).commandes.find((x) => x.id === commande);
    if (!connue) return refuser(404, "Commande introuvable");
    if (geste === "annuler") await licences.annuler(connue.id);
    else if (!licences.essai || aVerifier(connue.paiement)) return refuser(403, "Ce paiement ne se simule pas");
    else await licences.encaisser(connue.id, null);
    return c.json(await licences.lire(id));
  });
  api.post("/licences/activer", exigerVert, async (c) => {
    const { code } = await lireCorps(c.req.raw, z.object({ code: z.string().max(60) }));
    const lu = lireCodeLicence(code);
    if ("erreur" in lu) return refuser(400, lu.erreur);
    const entrepriseId = await licences.activer(c.var.utilisateur, lu.code);
    return c.json({ entrepriseId, compte: await compte(c.var.utilisateur.id) });
  });

  /* ---------- Administration de Fiessou ---------- */

  api.use("/administration/*", async (c, suite) => {
    if (!estAdministrateur(c.var.utilisateur)) return refuser(404, "Page introuvable");
    // Un prix ou un paiement ne change jamais sur une session laissée ouverte.
    if (c.req.method !== "GET") gardien.exigerPreuve(c.var.session);
    await suite();
  });
  api.get("/administration/licences", async (c) => c.json(await licences.administration()));
  api.put("/administration/offre", async (c) => {
    const lue = schemaOffre.safeParse(await c.req.json().catch(() => null));
    if (!lue.success) return refuser(400, lue.error.issues[0]?.message ?? "Offre mal formée");
    await licences.changerOffre(c.var.utilisateur, lue.data);
    return c.json(await licences.administration());
  });
  api.post("/administration/commandes/:id/:geste{valider|annuler}", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return refuser(404, "Commande introuvable");
    if (c.req.param("geste") === "annuler") await licences.annuler(id.data);
    else await licences.valider(c.var.utilisateur, id.data);
    return c.json(await licences.administration());
  });

  api.put("/entreprises/:id/fichiers/:fichier", async (c) => {
    await exigerRole(c.var.utilisateur, c.req.param("id"));
    const fermee = licences.refusOperation(await licences.periodesDe(base, c.req.param("id")), Date.now());
    if (fermee) return refuser(403, fermee);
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
    const { role, moi } = await exigerRole(c.var.utilisateur, c.req.param("id"));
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
    const { role } = await exigerRole(c.var.utilisateur, c.req.param("id"));
    // Un employé qui se déconnecte rend le stock réservé à son propre appareil, et seulement celui-là.
    await retirerAppareil(base, c.req.param("id"), appareil.data, role === "proprietaire" ? undefined : c.var.utilisateur.id);
    return c.json({ ok: true });
  });

  const app = new Hono();
  app.get("/api/sante", (c) => c.json({ ok: true }));
  app.on(["GET", "POST"], "/api/auth/*", (c) =>
    OUVERTES.has(c.req.path.slice("/api/auth".length)) ? auth.handler(c.req.raw) : refuser(404, "Adresse inconnue"),
  );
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
  // Avant le reste : l'annuaire se lit sans compte.
  app.route("/api/annuaire", annuaire.publique);
  /** Les prix de la page publique : ceux que l'administration vient de fixer. */
  app.get("/api/offre", async (c) => c.json(await licences.lireOffre()));
  app.route("/api", api);
  app.onError((erreur, c) => {
    if (erreur instanceof APIError) return c.json(erreur.body ?? {}, erreur.statusCode as 400);
    if (erreur instanceof HTTPException && erreur.res) return erreur.res;
    if (erreur instanceof HTTPException) return c.json({ message: erreur.message || "Demande refusée" }, erreur.status);
    console.error(erreur);
    return c.json({ message: "Le serveur a rencontré un problème. Réessayez." }, 500);
  });
  return app;
}
