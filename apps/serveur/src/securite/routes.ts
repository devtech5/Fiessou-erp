import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { jugerMotDePasse, lireCodeSecours, RANG_A_RETAPER, schemaTelephone } from "@fiessou/noyau";

import { account, session, user } from "../schema.ts";
import type { Cles } from "./cles.ts";
import { refus, type Gardien, type Session, type Utilisateur } from "./gardien.ts";

export type EnvSession = { Variables: { utilisateur: Utilisateur; session: Session } };

/** Le hachage de Better Auth, pour garder une seule façon de faire. */
export interface MotsDePasse {
  hacher(motDePasse: string): Promise<string>;
  verifier(d: { hash: string; password: string }): Promise<boolean>;
}

const code6 = z.string().regex(/^\d{6}$/);

/**
 * La sécurité du compte. Ces adresses répondent aussi à une session encore
 * bloquée : chacune dit donc elle-même ce qu'elle exige.
 */
export function routesSecurite(gardien: Gardien, cles: Cles, mots: MotsDePasse) {
  const { base, messager } = gardien;
  const r = new Hono<EnvSession>();
  const lire = async <S extends z.ZodType>(requete: Request, forme: S): Promise<z.infer<S>> => {
    const lu = forme.safeParse(await requete.json().catch(() => null));
    if (!lu.success) throw refus(400, "Demande incomplète ou mal formée");
    return lu.data;
  };
  /** L'état après l'action : l'écran n'a pas besoin de le redemander. */
  const etat = async (c: { var: EnvSession["Variables"] }) => {
    const u = (await gardien.lire(c.var.utilisateur.id))!;
    const [s] = await base.select().from(session).where(eq(session.id, c.var.session.id));
    return gardien.etat(u, s!);
  };
  /** Rien ne change dans le compte sans session ouverte et preuve récente. */
  const exigerMaitre = async (c: { var: EnvSession["Variables"] }, { preuve = true, avant = [] as (string | null)[] } = {}) => {
    const blocage = await gardien.blocageDe(c.var.utilisateur, c.var.session);
    if (blocage && !avant.includes(blocage)) throw refus(403, "Terminez d’abord la connexion.", "SESSION_BLOQUEE");
    if (preuve) gardien.exigerPreuve(c.var.session);
  };
  // Un gérant ou un comptable installe son double facteur avant d'entrer.
  const installation = { avant: ["a-proteger"] };
  const exigerNumero = (u: Utilisateur) => {
    if (!u.phoneNumberVerified) throw refus(403, "Vérifiez d’abord votre numéro.");
  };

  r.get("/", async (c) => c.json(await etat(c)));

  /* Prouver que c'est bien soi */
  r.post("/prouver/options", async (c) => c.json(await cles.optionsPreuve(c.var.session.id, c.var.utilisateur.id)));
  r.post("/prouver", async (c) => {
    const { utilisateur: u, session: s } = c.var;
    const p = await lire(
      c.req.raw,
      z.union([
        z.strictObject({ cle: z.looseObject({ id: z.string().max(1024) }) }),
        z.strictObject({ application: code6 }),
        z.strictObject({ secours: z.string().max(20).transform(lireCodeSecours).pipe(z.string().regex(/^\d{8}$/)) }),
        z.strictObject({ motDePasse: z.string().max(200) }),
      ]),
    );
    if ("cle" in p) {
      if ((await cles.verifier(s.id, p.cle as never, u.id)) === null) throw refus(400, "Empreinte refusée. Réessayez.", "CLE_REFUSEE");
      await gardien.marquerProuvee(s);
    } else if ("application" in p) await gardien.prouverParApplication(u, s, p.application);
    else if ("secours" in p) await gardien.prouverParSecours(u, s, p.secours);
    else {
      // Sur un compte protégé, le mot de passe seul ne prouve rien.
      if (u.protegeLe) throw refus(400, "Utilisez votre double facteur.");
      const [a] = await base
        .select()
        .from(account)
        .where(and(eq(account.userId, u.id), eq(account.providerId, "credential")));
      await gardien.essayer(u, s, async () => (a?.password && (await mots.verifier({ hash: a.password, password: p.motDePasse })) ? true : null));
      await gardien.marquerProuvee(s);
    }
    return c.json(await etat(c));
  });
  r.post("/appareil", async (c) => {
    await exigerMaitre(c, { preuve: false });
    const { aMoi } = await lire(c.req.raw, z.object({ aMoi: z.boolean() }));
    // Déclarer un appareil comme sien demande d'avoir passé le double facteur ici.
    if (aMoi && c.var.utilisateur.protegeLe) gardien.exigerPreuve(c.var.session);
    await gardien.declarerAppareil(c.var.utilisateur, c.var.session, aMoi);
    return c.json(await etat(c));
  });
  r.post("/invitation", async (c) => {
    const { jeton } = await lire(c.req.raw, z.object({ jeton: z.string().max(200) }));
    await gardien.accepterInvitation(c.var.utilisateur, c.var.session, jeton);
    return c.json(await etat(c));
  });

  /* Installer le double facteur */
  r.post("/cle/options", async (c) => {
    await exigerMaitre(c, installation);
    exigerNumero(c.var.utilisateur);
    return c.json(await cles.optionsAjout(c.var.utilisateur, c.var.session.id));
  });
  r.post("/cle", async (c) => {
    await exigerMaitre(c, installation);
    const { reponse, nom } = await lire(c.req.raw, z.object({ reponse: z.looseObject({}), nom: z.string().trim().min(1).max(80) }));
    if (!(await cles.ajouter(c.var.utilisateur, c.var.session.id, reponse as never, nom)))
      throw refus(400, "Cet appareil n’a pas pu enregistrer votre empreinte. Réessayez.");
    if (c.var.utilisateur.protegeLe) await gardien.prevenir(c.var.utilisateur, "protection.changee");
    return c.json(await etat(c));
  });
  r.post("/cle/retirer", async (c) => {
    await exigerMaitre(c);
    const { id } = await lire(c.req.raw, z.object({ id: z.string().max(1024) }));
    await gardien.retirerMoyen(c.var.utilisateur, { cle: id });
    return c.json(await etat(c));
  });
  r.post("/application", async (c) => {
    await exigerMaitre(c, installation);
    exigerNumero(c.var.utilisateur);
    return c.json(await gardien.preparerApplication(c.var.utilisateur));
  });
  r.post("/application/confirmer", async (c) => {
    await exigerMaitre(c, installation);
    const { code } = await lire(c.req.raw, z.object({ code: code6 }));
    const { utilisateur: u, session: s } = c.var;
    await gardien.essayer(u, s, () => gardien.consommerTotp(u.id, code));
    if (u.protegeLe) await gardien.prevenir(u, "protection.changee");
    return c.json(await etat(c));
  });
  r.post("/application/retirer", async (c) => {
    await exigerMaitre(c);
    await gardien.retirerMoyen(c.var.utilisateur, "application");
    return c.json(await etat(c));
  });
  r.post("/secours", async (c) => {
    await exigerMaitre(c, installation);
    return c.json(await gardien.creerSecours(c.var.utilisateur));
  });
  r.post("/secours/confirmer", async (c) => {
    await exigerMaitre(c, installation);
    const { lot, code } = await lire(c.req.raw, z.object({ lot: z.uuid(), code: z.string().max(20).transform(lireCodeSecours) }));
    await gardien.confirmerSecours(c.var.utilisateur, c.var.session, lot, RANG_A_RETAPER, code);
    return c.json(await etat(c));
  });

  /* Mot de passe */
  r.post("/mot-de-passe", async (c) => {
    await exigerMaitre(c, { avant: ["mot-de-passe"] });
    const { utilisateur: u, session: s } = c.var;
    if (!(await gardien.aMotDePasse(u.id))) throw refus(400, "Ce compte n’a pas de mot de passe.");
    const { motDePasse, fermerAutres } = await lire(c.req.raw, z.object({ motDePasse: z.string().max(200), fermerAutres: z.boolean() }));
    const raison = jugerMotDePasse(motDePasse, { nom: u.name, email: u.email });
    if (raison) throw refus(400, raison, "MOT_DE_PASSE_FAIBLE");
    await base
      .update(account)
      .set({ password: await mots.hacher(motDePasse), updatedAt: new Date() })
      .where(and(eq(account.userId, u.id), eq(account.providerId, "credential")));
    await gardien.finirMotDePasse(u, s, fermerAutres);
    return c.json(await etat(c));
  });

  /* Appareils et demandes */
  r.post("/appareils/:id/:geste{couper|bloquer|debloquer}", async (c) => {
    await exigerMaitre(c);
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) throw refus(404, "Appareil introuvable");
    const geste = c.req.param("geste");
    if (geste === "debloquer") await gardien.debloquerAppareil(c.var.utilisateur, id.data);
    else await gardien.couperAppareil(c.var.utilisateur, c.var.session, id.data, geste === "bloquer");
    return c.json(await etat(c));
  });
  /** Annuler reste possible sans preuve : c'est le geste de défense, et il ne donne rien à un voleur. */
  r.post("/demandes/:id/annuler", async (c) => {
    await exigerMaitre(c, { preuve: false });
    const id = z.uuid().safeParse(c.req.param("id"));
    if (id.success) await gardien.annulerDemande(c.var.utilisateur, id.data);
    return c.json(await etat(c));
  });

  const envoyerCode = async (usage: string, cible: string, envoi: (code: string) => Promise<void>) => {
    const code = await gardien.code(usage, cible);
    if (!code) throw refus(429, "Trop de codes demandés. Attendez une heure.");
    await envoi(`${code} est votre code Fiessou. Il est valable 10 minutes. Ne le donnez à personne.`);
  };

  /* Changer de numéro */
  r.post("/numero/code", async (c) => {
    await exigerMaitre(c);
    const { numero, canal } = await lire(c.req.raw, z.object({ numero: schemaTelephone, canal: z.enum(["whatsapp", "sms"]) }));
    if (!(await gardien.aMotDePasse(c.var.utilisateur.id))) throw refus(403, "Votre patron change ce numéro sur votre fiche.");
    await envoyerCode("numero", `${c.var.utilisateur.id}:${numero}`, (t) => messager.telephone(numero, t, canal));
    return c.json({ ok: true });
  });
  r.post("/numero", async (c) => {
    await exigerMaitre(c);
    const { utilisateur: u } = c.var;
    const { numero, code } = await lire(c.req.raw, z.object({ numero: schemaTelephone, code: code6 }));
    if (!(await gardien.verifierCode("numero", `${u.id}:${numero}`, code))) throw refus(400, "Code incorrect", "INVALID_OTP");
    const [pris] = await base.select({ id: user.id }).from(user).where(eq(user.phoneNumber, numero));
    if (pris) throw refus(400, "Numéro déjà pris", "PHONE_NUMBER_EXIST");
    await gardien.demander(u, "numero", numero);
    return c.json(await etat(c));
  });

  /* Téléphone perdu, sans code de secours : mot de passe et e-mail, puis 48 heures */
  const exigerPerte = async (c: { var: EnvSession["Variables"] }) => {
    const { utilisateur: u, session: s } = c.var;
    // Le mot de passe vient d'être donné : un code e-mail seul n'ouvre pas ce chemin.
    if ((await gardien.blocageDe(u, s)) !== "second-facteur" || s.pourMotDePasse || !(await gardien.aMotDePasse(u.id)))
      throw refus(403, "Entrez d’abord avec votre mot de passe.");
  };
  r.post("/perte/code", async (c) => {
    await exigerPerte(c);
    const { email } = c.var.utilisateur;
    await envoyerCode("perte", email, (t) => messager.email(email, "Récupérer votre compte", t));
    return c.json({ ok: true });
  });
  r.post("/perte", async (c) => {
    await exigerPerte(c);
    const { code } = await lire(c.req.raw, z.object({ code: code6 }));
    if (!(await gardien.verifierCode("perte", c.var.utilisateur.email, code))) throw refus(400, "Code incorrect", "INVALID_OTP");
    await gardien.demander(c.var.utilisateur, "perte", null);
    return c.json(await etat(c));
  });
  r.post("/perte/finir", async (c) => {
    await exigerPerte(c);
    const { code } = await lire(c.req.raw, z.object({ code: code6 }));
    await gardien.finirPerte(c.var.utilisateur, c.var.session, code);
    return c.json(await etat(c));
  });
  return r;
}
