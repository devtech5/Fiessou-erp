import { and, count, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import {
  chercher,
  lireFiltre,
  schemaDemandeDevis,
  schemaPage,
  schemaReponseDevis,
  SUITE_DEVIS,
  type AccesAnnuaire,
  type Carte,
  type DemandeEnvoyee,
  type DemandeRecue,
  type Details,
  type FicheAnnuaire,
  type PageAnnuaire,
  type Visiteur,
} from "@fiessou/noyau";

import type { Base } from "./base.ts";
import type { Messager } from "./messager.ts";
import { demandeDevis, entreprise, logo, membre, pageAnnuaire, user } from "./schema.ts";
import { compterDansFenetre, HEURE } from "./securite/essais.ts";
import { sansEmail, type Utilisateur } from "./securite/gardien.ts";

/** Au-delà, une même personne importune l'entreprise au lieu de lui parler. */
const EN_ATTENTE_MAX = 3;
const PAR_JOUR = 10;

export interface OptionsAnnuaire {
  base: Base;
  adresse: string;
  messager: Messager;
  /** Une session utilisable : la personne, et s'il lui reste quelque chose à prouver. Null sans session. */
  visiteur: (entetes: Headers) => Promise<{ utilisateur: Utilisateur; bloque: boolean } | null>;
  /** Les activités où cette personne travaille. */
  places: (u: Utilisateur) => Promise<ReadonlyMap<string, unknown>>;
  /** Pas de limite d'envois dans les exemples. */
  exemple: boolean;
}

const refuser = (status: 400 | 401 | 403 | 404 | 409 | 429, message: string): never => {
  throw new HTTPException(status, { message });
};

/** Le premier défaut trouvé, dans les mots du formulaire. */
export async function lireDemande<S extends z.ZodType>(requete: Request, forme: S): Promise<z.output<S>> {
  const lu = forme.safeParse(await requete.json().catch(() => null));
  if (lu.success) return lu.data;
  const defaut = lu.error.issues[0]?.message ?? "";
  // Les messages de Zod sont en anglais, les nôtres en français.
  return refuser(400, /^(Invalid|Too|Unrecognized|Expected|$)/.test(defaut) ? "Demande incomplète ou mal formée" : defaut);
}

const uuid = (v: string) => {
  const lu = z.uuid().safeParse(v);
  return lu.success ? lu.data : refuser(404, "Page introuvable");
};

const COLONNES = {
  id: entreprise.id,
  nom: entreprise.nom,
  slogan: entreprise.slogan,
  couleur: entreprise.couleur,
  logo: entreprise.logo,
  rubrique: pageAnnuaire.rubrique,
  ville: pageAnnuaire.ville,
  commune: pageAnnuaire.commune,
  horaires: pageAnnuaire.horaires,
};

export function creerAnnuaire({ base, adresse, messager, visiteur, places, exemple }: OptionsAnnuaire) {
  const prevenir = (u: Pick<Utilisateur, "email">, objet: string, texte: string) =>
    sansEmail(u.email) ? Promise.resolve() : messager.email(u.email, objet, texte).catch(console.error);

  const accesDe = (v: Awaited<ReturnType<typeof visiteur>>): AccesAnnuaire => {
    if (!v) return "ferme";
    const { utilisateur: u, bloque } = v;
    return !bloque && u.phoneNumberVerified && (u.emailVerified || sansEmail(u.email)) ? "ouvert" : "a-verifier";
  };
  const exigerOuvert = async (entetes: Headers): Promise<Utilisateur> => {
    const v = await visiteur(entetes);
    const acces = accesDe(v);
    if (acces === "ferme") return refuser(401, "Connectez-vous");
    if (acces !== "ouvert") return refuser(403, "Vérifiez d’abord votre compte");
    return v!.utilisateur;
  };

  const publiee = async (id: string) => {
    const [p] = await base
      .select({ carte: COLONNES, page: pageAnnuaire })
      .from(pageAnnuaire)
      .innerJoin(entreprise, eq(entreprise.id, pageAnnuaire.entrepriseId))
      .where(and(eq(pageAnnuaire.entrepriseId, id), eq(pageAnnuaire.publiee, true)));
    return p ?? refuser(404, "Cette entreprise n’est pas dans l’annuaire");
  };

  const envoyees = async (utilisateurId: string): Promise<DemandeEnvoyee[]> => {
    const lues = await base
      .select({ d: demandeDevis, nom: entreprise.nom })
      .from(demandeDevis)
      .innerJoin(entreprise, eq(entreprise.id, demandeDevis.entrepriseId))
      .where(eq(demandeDevis.utilisateurId, utilisateurId))
      .orderBy(desc(demandeDevis.creeLe))
      .limit(100);
    return lues.map(({ d, nom }) => ({ ...versDemande(d), entreprise: { id: d.entrepriseId, nom } }));
  };

  /* ---------- Ce que tout le monde peut appeler ---------- */

  const publique = new Hono();
  publique.use(csrf({ origin: new URL(adresse).origin }), bodyLimit({ maxSize: 16 * 1024 }));

  // Toutes les pages sont lues puis triées ici : simple et juste jusqu'à quelques milliers de pages.
  publique.get("/", async (c) => {
    const lues = await base
      .select({ carte: COLONNES, services: pageAnnuaire.services, presentation: pageAnnuaire.presentation })
      .from(pageAnnuaire)
      .innerJoin(entreprise, eq(entreprise.id, pageAnnuaire.entrepriseId))
      .where(eq(pageAnnuaire.publiee, true));
    const fiches = lues.map(({ carte, services, presentation }) => ({
      ...carte,
      mots: [presentation, ...services.flatMap((s) => [s.nom, s.detail])].join(" "),
    }));
    return c.json(chercher(fiches, lireFiltre(new URL(c.req.url).searchParams), Date.now()));
  });

  publique.get("/moi", async (c) => {
    const v = await visiteur(c.req.raw.headers);
    return c.json({ acces: accesDe(v), nom: v?.utilisateur.name ?? null } satisfies Visiteur);
  });

  publique.get("/demandes", async (c) => c.json(await envoyees((await exigerOuvert(c.req.raw.headers)).id)));

  publique.post("/demandes/:id/annuler", async (c) => {
    const u = await exigerOuvert(c.req.raw.headers);
    const { de, vers } = SUITE_DEVIS.annuler;
    const [faite] = await base
      .update(demandeDevis)
      .set({ statut: vers })
      .where(and(eq(demandeDevis.id, uuid(c.req.param("id"))), eq(demandeDevis.utilisateurId, u.id), eq(demandeDevis.statut, de)))
      .returning({ id: demandeDevis.id });
    if (!faite) return refuser(409, "L’entreprise a déjà répondu à cette demande.");
    return c.json(await envoyees(u.id));
  });

  publique.get("/:id", async (c) => {
    const { carte, page } = await publiee(uuid(c.req.param("id")));
    const acces = accesDe(await visiteur(c.req.raw.headers));
    return c.json({ carte: carte satisfies Carte, acces, details: acces === "ouvert" ? versDetails(page) : null } satisfies FicheAnnuaire);
  });

  publique.get("/:id/logo", async (c) => {
    const { carte } = await publiee(uuid(c.req.param("id")));
    const [l] = await base.select().from(logo).where(eq(logo.entrepriseId, carte.id));
    const lu = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(l?.image ?? "");
    if (!lu) return refuser(404, "Pas de logo");
    return c.body(new Uint8Array(Buffer.from(lu[2]!, "base64")), 200, {
      "content-type": lu[1]!,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
      // L'adresse porte la version du logo : un nouveau logo a une nouvelle adresse.
      "cache-control": "public, max-age=604800",
    });
  });

  publique.post("/:id/devis", async (c) => {
    const u = await exigerOuvert(c.req.raw.headers);
    const { carte, page } = await publiee(uuid(c.req.param("id")));
    const demande = await lireDemande(c.req.raw, schemaDemandeDevis);
    if ((await places(u)).has(carte.id)) return refuser(400, "C’est votre propre entreprise.");
    if (demande.service !== null && !page.services.some((s) => s.nom === demande.service))
      return refuser(400, "Ce service n’est plus proposé. Rechargez la page.");
    // L'identifiant vient de l'appareil : un double appui n'envoie pas deux demandes.
    const [connue] = await base.select().from(demandeDevis).where(eq(demandeDevis.id, demande.id));
    if (connue && connue.utilisateurId !== u.id) return refuser(400, "Identifiant déjà pris");
    if (!connue) {
      const [n] = await base
        .select({ n: count() })
        .from(demandeDevis)
        .where(and(eq(demandeDevis.utilisateurId, u.id), eq(demandeDevis.entrepriseId, carte.id), eq(demandeDevis.statut, "attente")));
      if (n!.n >= EN_ATTENTE_MAX) return refuser(429, "Vous avez déjà des demandes en attente dans cette entreprise. Attendez sa réponse.");
      if (!exemple && !(await compterDansFenetre(base, `devis:${u.id}`, PAR_JOUR, 24 * HEURE)))
        return refuser(429, "Vous avez envoyé beaucoup de demandes aujourd’hui. Réessayez demain.");
      const [creee] = await base
        .insert(demandeDevis)
        .values({ ...demande, entrepriseId: carte.id, utilisateurId: u.id })
        .onConflictDoNothing()
        .returning();
      if (creee) {
        const patrons = await base
          .select({ email: user.email })
          .from(membre)
          .innerJoin(user, eq(user.id, membre.utilisateurId))
          .where(eq(membre.entrepriseId, carte.id));
        for (const p of patrons)
          void prevenir(p, `Demande de devis pour ${carte.nom}`, `${u.name} vous demande un devis. Répondez dans Fiessou, module Annuaire.`);
      }
    }
    return c.json(await envoyees(u.id));
  });

  /* ---------- Du côté de l'entreprise : l'appelant a déjà vérifié le rôle ---------- */

  const recues = async (entrepriseId: string): Promise<DemandeRecue[]> => {
    const lues = await base
      .select({ d: demandeDevis, client: user.name, telephone: user.phoneNumber })
      .from(demandeDevis)
      .innerJoin(user, eq(user.id, demandeDevis.utilisateurId))
      .where(and(eq(demandeDevis.entrepriseId, entrepriseId), inArray(demandeDevis.statut, ["attente", "acceptee", "refusee", "terminee"])))
      .orderBy(desc(demandeDevis.creeLe))
      .limit(200);
    return lues.map(({ d, client, telephone }) => ({
      ...versDemande(d),
      client,
      telephone: d.statut === "acceptee" || d.statut === "terminee" ? telephone : null,
    }));
  };

  return {
    publique,
    recues,
    async lirePage(entrepriseId: string): Promise<PageAnnuaire | null> {
      const [p] = await base.select().from(pageAnnuaire).where(eq(pageAnnuaire.entrepriseId, entrepriseId));
      return p ? versPage(p) : null;
    },
    async enregistrerPage(entrepriseId: string, requete: Request): Promise<PageAnnuaire> {
      const page = await lireDemande(requete, schemaPage);
      const [p] = await base
        .insert(pageAnnuaire)
        .values({ entrepriseId, ...page })
        .onConflictDoUpdate({ target: pageAnnuaire.entrepriseId, set: { ...page, modifieLe: new Date() } })
        .returning();
      return versPage(p!);
    },
    async repondre(entrepriseId: string, par: Utilisateur, demandeId: string, requete: Request): Promise<DemandeRecue[]> {
      const { geste, message } = await lireDemande(requete, schemaReponseDevis);
      const { de, vers } = SUITE_DEVIS[geste];
      const [faite] = await base
        .update(demandeDevis)
        .set({ statut: vers, ...(geste !== "terminer" && { reponse: message, parUtilisateur: par.id, reponduLe: new Date() }) })
        .where(and(eq(demandeDevis.id, uuid(demandeId)), eq(demandeDevis.entrepriseId, entrepriseId), eq(demandeDevis.statut, de)))
        .returning();
      if (!faite) return refuser(409, "Cette demande a déjà changé. Actualisez la liste.");
      if (geste !== "terminer") {
        const [[client], [e]] = await Promise.all([
          base.select({ email: user.email }).from(user).where(eq(user.id, faite.utilisateurId)),
          base.select({ nom: entreprise.nom }).from(entreprise).where(eq(entreprise.id, entrepriseId)),
        ]);
        const suite = geste === "accepter" ? "a accepté votre demande et vous rappelle." : "ne peut pas répondre à votre demande.";
        void prevenir(client!, `Votre demande de devis à ${e!.nom}`, `${e!.nom} ${suite}${message ? ` Message : ${message}` : ""}`);
      }
      return recues(entrepriseId);
    },
  };
}

/** Le nombre porté par la tuile « Annuaire ». */
export async function devisEnAttente(base: Pick<Base, "select">, ids: readonly string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const lus = await base
    .select({ id: demandeDevis.entrepriseId, n: count() })
    .from(demandeDevis)
    .where(and(inArray(demandeDevis.entrepriseId, [...ids]), eq(demandeDevis.statut, "attente")))
    .groupBy(demandeDevis.entrepriseId);
  return new Map(lus.map(({ id, n }) => [id, n]));
}

const versDemande = (d: typeof demandeDevis.$inferSelect) => ({
  id: d.id,
  service: d.service,
  besoin: d.besoin,
  statut: d.statut,
  reponse: d.reponse,
  creeLe: d.creeLe.getTime(),
  reponduLe: d.reponduLe?.getTime() ?? null,
});
const versPage = ({ entrepriseId: _, modifieLe: __, ...p }: typeof pageAnnuaire.$inferSelect): PageAnnuaire => ({
  ...p,
  // La base rend une liste ordinaire là où la forme attend des paires.
  horaires: p.horaires as PageAnnuaire["horaires"],
});
const versDetails = (p: typeof pageAnnuaire.$inferSelect): Details => ({
  presentation: p.presentation,
  services: p.services,
  telephone: p.telephone,
  whatsapp: p.whatsapp,
  email: p.email,
  site: p.site,
  adresse: p.adresse,
  repere: p.repere,
  position: p.position,
});
