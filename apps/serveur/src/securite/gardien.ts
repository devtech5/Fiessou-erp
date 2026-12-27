import { randomUUID } from "node:crypto";

import { and, count, desc, eq, gt, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  accesSensible,
  CODES_SECOURS,
  EVENEMENTS,
  niveauDe,
  nouvelId,
  type AppareilEnAttente,
  type Blocage,
  type Niveau,
  type Securite,
  type TypeEvenement,
} from "@fiessou/noyau";

import type { Base } from "../base.ts";
import { rolesDe } from "../droits.ts";
import type { Messager } from "../messager.ts";
import * as schema from "../schema.ts";
import { chiffresAuHasard, creerCoffre, nouveauSecretTotp, pareils, verifierTotp } from "./coffre.ts";
import { creerCode, verifierCode } from "./codes.ts";
import { HEURE, MINUTE, nettoyerEssais, oublierEssais, prendreEssai } from "./essais.ts";

/** Adresse de remplissage d'un employé sans e-mail : le domaine « .invalid » n'existe jamais. */
export const SANS_EMAIL = "@sans-email.invalid";
export const sansEmail = (email: string) => email.trim().toLowerCase().endsWith(SANS_EMAIL);

export type Utilisateur = typeof schema.user.$inferSelect;
export type Session = typeof schema.session.$inferSelect;

/** Un changement important demande une preuve d'identité de moins de dix minutes. */
const PREUVE = 10 * MINUTE;
/** Le temps laissé au vrai propriétaire pour s'opposer. */
const DELAI = 48 * HEURE;
const APPAREIL_PRETE = 12 * HEURE;

export const refus = (status: 400 | 403 | 404 | 409 | 429, message: string, code?: string) =>
  new HTTPException(status, { message, res: Response.json({ message, code }, { status }) });

const nomNavigateur = (agent: string | null) => {
  const a = agent ?? "";
  const systeme = /Android/.test(a)
    ? "Android"
    : /iPhone|iPad/.test(a)
      ? "iPhone ou iPad"
      : /Windows/.test(a)
        ? "Windows"
        : /Macintosh/.test(a)
          ? "Mac"
          : /Linux/.test(a)
            ? "Linux"
            : "Appareil";
  const navigateur = /Edg\//.test(a) ? "Edge" : /Firefox/.test(a) ? "Firefox" : /Chrome/.test(a) ? "Chrome" : /Safari/.test(a) ? "Safari" : "";
  return navigateur ? `${systeme}, ${navigateur}` : systeme;
};

/**
 * Garde l'entrée des comptes : appareils connus, double facteur, codes de
 * secours, alertes et délais. `exemple` ouvre tout : la démonstration a sa
 * propre porte, et ses personnages n'ont ni téléphone ni empreinte.
 */
export function creerGardien(o: { base: Base; secret: string; messager: Messager; exemple: boolean }) {
  const { base, messager, exemple } = o;
  const coffre = creerCoffre(o.secret);
  const { user, session, appareilCompte, cleAcces, applicationCodes, codeSecours, demandeCompte, evenementCompte } = schema;

  const lire = async (id: string): Promise<Utilisateur | null> => (await base.select().from(user).where(eq(user.id, id)))[0] ?? null;

  /** Prévient partout. Un message qui ne part pas ne bloque jamais la protection elle-même. */
  async function prevenir(u: Utilisateur, type: TypeEvenement, detail: string | null = null, numero = u.phoneNumberVerified && u.phoneNumber) {
    if (exemple) return;
    await base.insert(evenementCompte).values({ id: nouvelId(), utilisateurId: u.id, type, detail });
    const texte = `Fiessou : ${EVENEMENTS[type].toLowerCase()}${detail ? ` (${detail})` : ""}. Si ce n’est pas vous, ouvrez Fiessou, puis Paramètres et Sécurité, et bloquez l’appareil.`;
    const envois = [
      ...(sansEmail(u.email) ? [] : [messager.email(u.email, EVENEMENTS[type], texte)]),
      ...(numero ? [messager.telephone(numero, texte, "whatsapp")] : []),
    ];
    for (const r of await Promise.allSettled(envois)) if (r.status === "rejected") console.error("Alerte non envoyée", r.reason);
  }

  async function finirMotDePasse(u: Utilisateur, s: Session, fermerAutres: boolean) {
    await base.update(session).set({ pourMotDePasse: false }).where(eq(session.id, s.id));
    // Une autre session ouverte par un code e-mail n'a plus de raison d'être.
    await base.delete(session).where(and(eq(session.userId, u.id), eq(session.pourMotDePasse, true)));
    if (fermerAutres) await fermerSessions(u.id, s.id);
    await prevenir(u, "mot-de-passe.change");
  }

  /* Appareils */
  const empreinteAppareil = (jeton: string) => coffre.empreinte("appareil", jeton);
  async function appareilConnu(utilisateurId: string, jeton: string | null) {
    if (!jeton) return null;
    const [a] = await base
      .select()
      .from(appareilCompte)
      .where(and(eq(appareilCompte.utilisateurId, utilisateurId), eq(appareilCompte.empreinte, empreinteAppareil(jeton))));
    return a ?? null;
  }
  /** Rend l'appareil de cette session, et prévient si le compte ne l'a jamais vu. */
  async function reconnaitre(u: Utilisateur, jeton: string, agent: string | null) {
    const connu = await appareilConnu(u.id, jeton);
    if (connu) {
      if (!connu.bloqueLe) await base.update(appareilCompte).set({ vuLe: new Date() }).where(eq(appareilCompte.id, connu.id));
      return connu;
    }
    const [{ n } = { n: 0 }] = await base.select({ n: count() }).from(appareilCompte).where(eq(appareilCompte.utilisateurId, u.id));
    const [nouveau] = await base
      .insert(appareilCompte)
      .values({ id: nouvelId(), utilisateurId: u.id, empreinte: empreinteAppareil(jeton), nom: nomNavigateur(agent) })
      .returning();
    if (n > 0) await prevenir(u, "appareil.nouveau", nouveau!.nom);
    return nouveau!;
  }
  const fermerSessions = (utilisateurId: string, sauf?: string) =>
    base.delete(session).where(and(eq(session.userId, utilisateurId), sauf ? ne(session.id, sauf) : undefined));

  /* État d'une session */
  async function blocageDe(u: Utilisateur, s: Session): Promise<Blocage | null> {
    if (exemple) return null;
    if (u.protegeLe && !s.prouvee) return "second-facteur";
    if (s.pourMotDePasse) return "mot-de-passe";
    if (sansEmail(u.email)) {
      const [a] = s.appareilId ? await base.select().from(appareilCompte).where(eq(appareilCompte.id, s.appareilId)) : [];
      if (!a?.deConfiance) return "appareil";
      if (!u.protegeLe && [...(await rolesDe(base, u.id)).values()].some((p) => accesSensible(p.role))) return "a-proteger";
    }
    return null;
  }
  /**
   * Les activités ouvertes à cette personne. Un accès sensible attend le double
   * facteur ; ses propres activités restent ouvertes, sinon n'importe quel
   * patron pourrait fermer un compte en lui donnant un accès de gérant.
   */
  async function places(u: Utilisateur) {
    const toutes = await rolesDe(base, u.id);
    if (!exemple && !u.protegeLe) for (const [id, p] of toutes) if (accesSensible(p.role)) toutes.delete(id);
    return toutes;
  }
  const niveau = (u: Utilisateur): Niveau =>
    exemple ? "vert" : niveauDe({ emailVerifie: u.emailVerified, telephoneVerifie: u.phoneNumberVerified, protege: u.protegeLe !== null });

  const preuveValable = (s: Session) => exemple || (s.prouveeLe !== null && Date.now() - s.prouveeLe.getTime() < PREUVE);
  function exigerPreuve(s: Session) {
    if (!preuveValable(s)) throw refus(403, "Confirmez d’abord que c’est bien vous.", "PREUVE");
  }
  const aMotDePasse = async (id: string) =>
    (
      await base
        .select({ id: schema.account.id })
        .from(schema.account)
        .where(and(eq(schema.account.userId, id), eq(schema.account.providerId, "credential"), isNotNull(schema.account.password)))
    ).length > 0;

  async function moyens(id: string) {
    const [cles, [application]] = await Promise.all([
      base.select().from(cleAcces).where(eq(cleAcces.utilisateurId, id)).orderBy(cleAcces.creeLe),
      base
        .select()
        .from(applicationCodes)
        .where(and(eq(applicationCodes.utilisateurId, id), isNotNull(applicationCodes.confirmeeLe))),
    ]);
    return { cles, application: application ?? null };
  }

  async function etat(u: Utilisateur, s: Session): Promise<Securite> {
    const [{ cles, application }, blocage, mdp, appareils, demandes, evenements, restants] = await Promise.all([
      moyens(u.id),
      blocageDe(u, s),
      aMotDePasse(u.id),
      base.select().from(appareilCompte).where(eq(appareilCompte.utilisateurId, u.id)).orderBy(desc(appareilCompte.vuLe)).limit(30),
      base
        .select()
        .from(demandeCompte)
        .where(and(eq(demandeCompte.utilisateurId, u.id), isNull(demandeCompte.closeLe))),
      base.select().from(evenementCompte).where(eq(evenementCompte.utilisateurId, u.id)).orderBy(desc(evenementCompte.creeLe)).limit(20),
      u.lotSecours
        ? base
            .select({ n: count() })
            .from(codeSecours)
            .where(and(eq(codeSecours.lot, u.lotSecours), isNull(codeSecours.utiliseLe)))
        : [{ n: 0 }],
    ]);
    // Avant le double facteur, on ne montre que ce qu'il faut pour le passer.
    const ouvert = blocage !== "second-facteur";
    return {
      nom: u.name,
      email: ouvert && !sansEmail(u.email) ? u.email : null,
      telephone: ouvert ? u.phoneNumber : null,
      niveau: niveau(u),
      blocage,
      aMotDePasse: mdp,
      preuveValable: preuveValable(s),
      appareilNouveau: !appareils.find((a) => a.id === s.appareilId)?.deConfiance,
      application: application !== null,
      aUneCle: cles.length > 0,
      cles: ouvert ? cles.map((c) => ({ id: c.id, nom: c.nom, creeLe: c.creeLe.getTime() })) : [],
      codesRestants: restants[0]?.n ?? 0,
      appareils: ouvert
        ? appareils.map((a) => ({
            id: a.id,
            nom: a.nom,
            ici: a.id === s.appareilId,
            deConfiance: a.deConfiance,
            bloque: a.bloqueLe !== null,
            vuLe: a.vuLe.getTime(),
          }))
        : [],
      demandes: demandes
        .filter((d) => ouvert || d.type === "perte")
        .map((d) => ({ id: d.id, type: d.type, valeur: ouvert ? d.valeur : null, disponibleLe: d.disponibleLe.getTime() })),
      evenements: ouvert ? evenements.map((e) => ({ id: e.id, type: e.type, detail: e.detail, quand: e.creeLe.getTime() })) : [],
    };
  }

  /* Double facteur */
  /** Cinq erreurs bloquent quinze minutes, sur l'appareil fautif seulement. */
  async function essayer<T>(u: Utilisateur, s: Session, verifier: () => Promise<T | null>): Promise<T> {
    const cle = `facteur:${u.id}:${s.appareilId}`;
    const connu = s.appareilId && (await base.select().from(appareilCompte).where(eq(appareilCompte.id, s.appareilId)))[0]?.deConfiance;
    const rang = await prendreEssai(base, cle);
    // Un voleur peut effacer ses cookies et paraître neuf : les inconnus partagent aussi un compteur.
    const commun = connu ? 1 : await prendreEssai(base, `facteur:${u.id}:inconnus`, { max: 20, duree: HEURE });
    if (rang === null || commun === null) throw refus(429, "Trop d’erreurs. Attendez 15 minutes sur cet appareil.", "BLOQUE");
    const bon = await verifier();
    if (bon === null) {
      if (rang === 5) await prevenir(u, "essais.bloques");
      throw refus(400, "Ce n’est pas le bon code.", "MAUVAIS_CODE");
    }
    await oublierEssais(base, cle);
    return bon;
  }
  async function marquerProuvee(s: Session) {
    await base.update(session).set({ prouvee: true, prouveeLe: new Date() }).where(eq(session.id, s.id));
  }

  async function lireApplication(id: string) {
    const [a] = await base.select().from(applicationCodes).where(eq(applicationCodes.utilisateurId, id));
    return a ?? null;
  }
  /** Rend vrai une seule fois par code, même si deux demandes arrivent ensemble. */
  async function consommerTotp(id: string, code: string): Promise<true | null> {
    const a = await lireApplication(id);
    const pas = a && verifierTotp(coffre.dechiffrer(a.secret), code, a.dernierPas);
    if (!a || pas === null) return null;
    const pris = await base
      .update(applicationCodes)
      .set({ dernierPas: pas!, confirmeeLe: a.confirmeeLe ?? new Date() })
      .where(and(eq(applicationCodes.utilisateurId, id), eq(applicationCodes.dernierPas, a.dernierPas)))
      .returning();
    return pris.length === 1 ? true : null;
  }

  const prouverParApplication = async (u: Utilisateur, s: Session, code: string) => {
    if (!(await moyens(u.id)).application) throw refus(400, "Aucune application de codes sur ce compte.");
    await essayer(u, s, () => consommerTotp(u.id, code));
    await marquerProuvee(s);
  };
  const prouverParSecours = async (u: Utilisateur, s: Session, code: string) => {
    await essayer(u, s, async () => {
      if (!u.lotSecours) return null;
      const [pris] = await base
        .update(codeSecours)
        .set({ utiliseLe: new Date() })
        .where(
          and(
            eq(codeSecours.lot, u.lotSecours),
            eq(codeSecours.empreinte, coffre.empreinte("secours", u.id, code)),
            isNull(codeSecours.utiliseLe),
          ),
        )
        .returning();
      return pris ?? null;
    });
    await marquerProuvee(s);
    await prevenir(u, "secours.utilise");
  };

  async function preparerApplication(u: Utilisateur) {
    if ((await moyens(u.id)).application) throw refus(400, "Une application de codes est déjà active. Retirez-la d’abord.");
    const secret = nouveauSecretTotp();
    const valeurs = { secret: coffre.chiffrer(secret), confirmeeLe: null, dernierPas: 0 };
    await base
      .insert(applicationCodes)
      .values({ utilisateurId: u.id, ...valeurs })
      .onConflictDoUpdate({ target: applicationCodes.utilisateurId, set: valeurs });
    const nom = encodeURIComponent(`Fiessou:${sansEmail(u.email) ? u.phoneNumber : u.email}`);
    return { secret, lien: `otpauth://totp/${nom}?secret=${secret}&issuer=Fiessou` };
  }

  /** Les codes ne sont montrés qu'ici. L'ancien lot sert encore tant que le nouveau n'est pas confirmé. */
  async function creerSecours(u: Utilisateur) {
    const { cles, application } = await moyens(u.id);
    if (cles.length === 0 && !application) throw refus(400, "Choisissez d’abord votre double facteur.");
    const lot = randomUUID();
    const codes = new Set<string>();
    while (codes.size < CODES_SECOURS) codes.add(chiffresAuHasard(8));
    const garde = u.lotSecours ? ne(codeSecours.lot, u.lotSecours) : undefined;
    await base.delete(codeSecours).where(and(eq(codeSecours.utilisateurId, u.id), garde));
    await base.insert(codeSecours).values(
      [...codes].map((code, i) => ({ utilisateurId: u.id, lot, rang: i + 1, empreinte: coffre.empreinte("secours", u.id, code) })),
    );
    return { lot, codes: [...codes] };
  }
  /** La personne retape un des codes : elle les a donc bien gardés. Le compte passe alors au vert. */
  async function confirmerSecours(u: Utilisateur, s: Session, lot: string, rang: number, code: string) {
    await essayer(u, s, async () => {
      const [c] = await base
        .select()
        .from(codeSecours)
        .where(and(eq(codeSecours.utilisateurId, u.id), eq(codeSecours.lot, lot), eq(codeSecours.rang, rang)));
      return c && pareils(c.empreinte, coffre.empreinte("secours", u.id, code)) ? true : null;
    });
    await base
      .update(user)
      .set({ lotSecours: lot, protegeLe: u.protegeLe ?? new Date() })
      .where(eq(user.id, u.id));
    await base.delete(codeSecours).where(and(eq(codeSecours.utilisateurId, u.id), ne(codeSecours.lot, lot)));
    await marquerProuvee(s);
    if (u.protegeLe) return prevenir(u, "secours.renouveles");
    // Le compte devient protégé : ce qui s'est ouvert sans double facteur se ferme.
    await fermerSessions(u.id, s.id);
    if (s.appareilId && !sansEmail(u.email))
      await base.update(appareilCompte).set({ deConfiance: true }).where(eq(appareilCompte.id, s.appareilId));
    await prevenir(u, "protection.activee");
  }

  async function retirerMoyen(u: Utilisateur, quoi: { cle: string } | "application") {
    const { cles, application } = await moyens(u.id);
    const reste = cles.length + (application ? 1 : 0);
    if (u.protegeLe && reste <= 1) throw refus(400, "Ajoutez un autre double facteur avant de retirer celui-ci.");
    if (quoi === "application") await base.delete(applicationCodes).where(eq(applicationCodes.utilisateurId, u.id));
    else await base.delete(cleAcces).where(and(eq(cleAcces.utilisateurId, u.id), eq(cleAcces.id, quoi.cle)));
    await prevenir(u, "protection.changee");
  }

  /** « Est-ce votre appareil ? » Oui : le mot de passe y suffira. Non : la session s'arrête le soir même. */
  async function declarerAppareil(u: Utilisateur, s: Session, aMoi: boolean) {
    if (!s.appareilId || sansEmail(u.email)) return;
    if (aMoi) await base.update(appareilCompte).set({ deConfiance: true }).where(eq(appareilCompte.id, s.appareilId));
    else
      await base
        .update(session)
        .set({ expiresAt: new Date(Date.now() + APPAREIL_PRETE) })
        .where(eq(session.id, s.id));
  }
  async function couperAppareil(u: Utilisateur, s: Session, id: string, bloquer: boolean) {
    if (id === s.appareilId) throw refus(400, "Pour cet appareil, déconnectez-vous.");
    const [a] = await base
      .update(appareilCompte)
      .set({ deConfiance: false, ...(bloquer && { bloqueLe: new Date() }) })
      .where(and(eq(appareilCompte.id, id), eq(appareilCompte.utilisateurId, u.id)))
      .returning();
    if (!a) throw refus(404, "Appareil introuvable");
    await base.delete(session).where(and(eq(session.userId, u.id), eq(session.appareilId, id)));
    if (bloquer) await prevenir(u, "appareil.bloque", a.nom);
  }
  const debloquerAppareil = (u: Utilisateur, id: string) =>
    base
      .update(appareilCompte)
      .set({ bloqueLe: null })
      .where(and(eq(appareilCompte.id, id), eq(appareilCompte.utilisateurId, u.id)));

  /* Demandes qui attendent 48 heures */
  async function demander(u: Utilisateur, type: "numero" | "perte", valeur: string | null) {
    await base
      .update(demandeCompte)
      .set({ closeLe: new Date() })
      .where(and(eq(demandeCompte.utilisateurId, u.id), eq(demandeCompte.type, type), isNull(demandeCompte.closeLe)));
    await base
      .insert(demandeCompte)
      .values({ id: nouvelId(), utilisateurId: u.id, type, valeur, disponibleLe: new Date(Date.now() + DELAI) });
    await prevenir(u, type === "numero" ? "numero.demande" : "perte.demande", valeur);
  }
  async function annulerDemande(u: Utilisateur, id: string) {
    const fermees = await base
      .update(demandeCompte)
      .set({ closeLe: new Date() })
      .where(and(eq(demandeCompte.id, id), eq(demandeCompte.utilisateurId, u.id), isNull(demandeCompte.closeLe)))
      .returning();
    if (fermees[0]) await prevenir(u, "demande.annulee");
  }
  /** Applique les changements de numéro dont le délai est passé. */
  async function appliquerNumeros() {
    const mures = await base
      .select()
      .from(demandeCompte)
      .where(and(eq(demandeCompte.type, "numero"), isNull(demandeCompte.closeLe), lte(demandeCompte.disponibleLe, new Date())));
    for (const d of mures) {
      const u = await lire(d.utilisateurId);
      const change = await base
        .update(user)
        .set({ phoneNumber: d.valeur })
        .where(eq(user.id, d.utilisateurId))
        .then(
          () => true,
          // Entre-temps, un autre compte a pris ce numéro : la demande s'arrête là.
          () => false,
        );
      await base.update(demandeCompte).set({ closeLe: new Date() }).where(eq(demandeCompte.id, d.id));
      if (change && u) await prevenir(u, "numero.change", d.valeur);
    }
  }
  /** Le téléphone est perdu, les codes de secours aussi : mot de passe, code e-mail et 48 heures d'attente. */
  async function finirPerte(u: Utilisateur, s: Session, code: string) {
    const [d] = await base
      .select()
      .from(demandeCompte)
      .where(and(eq(demandeCompte.utilisateurId, u.id), eq(demandeCompte.type, "perte"), isNull(demandeCompte.closeLe)));
    if (!d || d.disponibleLe > new Date()) throw refus(403, "Le délai de 48 heures n’est pas terminé.");
    if (!(await verifierCode(base, coffre, "perte", u.email, code))) throw refus(400, "Ce code n’est pas le bon.", "INVALID_OTP");
    await base.transaction(async (tx) => {
      await tx.update(demandeCompte).set({ closeLe: new Date() }).where(eq(demandeCompte.id, d.id));
      await tx.delete(cleAcces).where(eq(cleAcces.utilisateurId, u.id));
      await tx.delete(applicationCodes).where(eq(applicationCodes.utilisateurId, u.id));
      await tx.delete(codeSecours).where(eq(codeSecours.utilisateurId, u.id));
      await tx.update(appareilCompte).set({ deConfiance: false }).where(eq(appareilCompte.utilisateurId, u.id));
      await tx.update(user).set({ protegeLe: null, lotSecours: null }).where(eq(user.id, u.id));
      await tx.update(session).set({ prouvee: true, prouveeLe: new Date() }).where(eq(session.id, s.id));
      await tx.delete(session).where(and(eq(session.userId, u.id), ne(session.id, s.id)));
    });
    await prevenir(u, "perte.finie");
  }

  /* Téléphones du personnel */
  const { personne, affectation, invitation } = schema;
  /** Les téléphones d'employés sans mot de passe, inscrits au personnel de ce patron et pas encore acceptés. */
  const requeteAttente = (patronId: string) =>
    base
      .selectDistinct({ id: appareilCompte.id, personne: personne.nom, appareil: appareilCompte.nom, quand: appareilCompte.creeLe, compteId: user.id })
      .from(appareilCompte)
      .innerJoin(user, eq(user.id, appareilCompte.utilisateurId))
      .innerJoin(personne, eq(personne.telephone, user.phoneNumber))
      .innerJoin(affectation, eq(affectation.personneId, personne.id))
      .where(
        and(
          eq(personne.compteId, patronId),
          isNotNull(affectation.acces),
          eq(appareilCompte.deConfiance, false),
          isNull(appareilCompte.bloqueLe),
          eq(user.emailVerified, false),
        ),
      );
  const appareilsEnAttente = async (patronId: string): Promise<AppareilEnAttente[]> =>
    exemple ? [] : (await requeteAttente(patronId)).map((a) => ({ id: a.id, personne: a.personne, appareil: a.appareil, quand: a.quand.getTime() }));
  async function deciderAppareil(patronId: string, id: string, accepter: boolean) {
    const attendu = (await requeteAttente(patronId)).find((a) => a.id === id);
    if (!attendu) throw refus(404, "Cette demande n’existe plus.");
    await base
      .update(appareilCompte)
      .set(accepter ? { deConfiance: true } : { bloqueLe: new Date() })
      .where(eq(appareilCompte.id, id));
    if (!accepter) await base.delete(session).where(eq(session.appareilId, id));
  }
  async function inviter(personneId: string, jeton: string) {
    await base.delete(invitation).where(eq(invitation.personneId, personneId));
    await base
      .insert(invitation)
      .values({ empreinte: coffre.empreinte("invitation", jeton), personneId, expireLe: new Date(Date.now() + 24 * HEURE) });
  }
  /** Le lien d'invitation autorise le téléphone de la personne invitée, et celui de personne d'autre. */
  async function accepterInvitation(u: Utilisateur, s: Session, jeton: string) {
    if (!s.appareilId || !u.phoneNumberVerified || !u.phoneNumber) return;
    const [i] = await base
      .select({ empreinte: invitation.empreinte })
      .from(invitation)
      .innerJoin(personne, eq(personne.id, invitation.personneId))
      .where(
        and(
          eq(invitation.empreinte, coffre.empreinte("invitation", jeton)),
          eq(personne.telephone, u.phoneNumber),
          isNull(invitation.utiliseeLe),
          gt(invitation.expireLe, new Date()),
        ),
      );
    if (!i) throw refus(400, "Cette invitation n’est plus valable. Demandez à votre patron d’accepter ce téléphone.", "INVITATION");
    const prise = await base
      .update(invitation)
      .set({ utiliseeLe: new Date() })
      .where(and(eq(invitation.empreinte, i.empreinte), isNull(invitation.utiliseeLe)))
      .returning();
    if (prise[0]) await base.update(appareilCompte).set({ deConfiance: true }).where(eq(appareilCompte.id, s.appareilId));
  }

  /** À lancer de temps en temps. */
  const entretenir = async () => {
    await appliquerNumeros();
    await nettoyerEssais(base);
  };

  return {
    base,
    coffre,
    messager,
    exemple,
    lire,
    prevenir,
    appareilConnu,
    reconnaitre,
    finirMotDePasse,
    blocageDe,
    places,
    niveau,
    exigerPreuve,
    aMotDePasse,
    moyens,
    etat,
    essayer,
    marquerProuvee,
    consommerTotp,
    prouverParApplication,
    prouverParSecours,
    preparerApplication,
    creerSecours,
    confirmerSecours,
    retirerMoyen,
    declarerAppareil,
    couperAppareil,
    debloquerAppareil,
    demander,
    annulerDemande,
    finirPerte,
    appareilsEnAttente,
    deciderAppareil,
    inviter,
    accepterInvitation,
    entretenir,
    code: (usage: string, cible: string) => creerCode(base, coffre, usage, cible),
    verifierCode: (usage: string, cible: string, code: string) => verifierCode(base, coffre, usage, cible, code),
  };
}
export type Gardien = ReturnType<typeof creerGardien>;
