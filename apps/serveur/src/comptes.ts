import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, phoneNumber } from "better-auth/plugins";
import { eq } from "drizzle-orm";

import { normaliserTelephone } from "@fiessou/noyau";

import { employeAvecAcces } from "./droits.ts";
import * as schema from "./schema.ts";
import type { Cles } from "./securite/cles.ts";
import { nouveauJeton } from "./securite/coffre.ts";
import { ESSAIS, HEURE, oublierEssais, prendreEssai } from "./securite/essais.ts";
import { SANS_EMAIL, type Gardien, type Session } from "./securite/gardien.ts";
import { adresseIp, porte } from "./securite/porte.ts";

const DUREE_CODE = 10 * 60;
const texteCode = (code: string) => `${code} est votre code Fiessou. Il est valable 10 minutes. Ne le donnez à personne.`;
const COOKIE_APPAREIL = "fiessou-appareil";

/** Les seules adresses de connexion ouvertes. Tout le reste de Better Auth reste fermé, même après une mise à jour. */
export const OUVERTES = new Set([
  "/sign-in/email",
  "/sign-out",
  "/phone-number/send-otp",
  "/phone-number/verify",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
  "/inscription/code",
  "/inscription/verifier",
  "/inscription/compte",
  "/oubli/code",
  "/oubli/verifier",
  "/cle/options",
  "/cle/entrer",
]);

/**
 * Le compte se crée par e-mail ; le numéro s'ajoute ensuite, puis le double
 * facteur. Un employé entre avec son seul numéro, si son patron lui a donné un accès.
 */
export function creerComptes({ adresse, secret, gardien, cles }: { adresse: string; secret: string; gardien: Gardien; cles: Cles }) {
  const { base, messager, exemple } = gardien;
  return betterAuth({
    baseURL: adresse,
    secret,
    database: drizzleAdapter(base, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    session: {
      // Une caisse peut rester longtemps sans réseau : la session dure 90 jours.
      expiresIn: 90 * 24 * 3600,
      updateAge: 24 * 3600,
      additionalFields: {
        appareilId: { type: "string", required: false, input: false },
        prouvee: { type: "boolean", required: false, input: false },
        prouveeLe: { type: "date", required: false, input: false },
        pourMotDePasse: { type: "boolean", required: false, input: false },
      },
    },
    // La démonstration garde sa propre porte, et ses personnages entrent souvent.
    ...(exemple && { rateLimit: { enabled: false } }),
    telemetry: { enabled: false },
    databaseHooks: {
      session: {
        create: {
          /** Toute session passe ici, quelle que soit la porte : l'appareil y est reconnu. */
          before: async (s, ctx) => {
            const u = await gardien.lire(s.userId);
            if (!u || !ctx || exemple) return { data: { ...s, prouvee: true, prouveeLe: new Date() } };
            let jeton = ctx.getCookie(COOKIE_APPAREIL);
            if (!jeton) {
              jeton = nouveauJeton();
              ctx.setCookie(COOKIE_APPAREIL, jeton, {
                httpOnly: true,
                sameSite: "lax",
                secure: adresse.startsWith("https:"),
                path: "/",
                maxAge: 400 * 24 * 3600,
              });
            }
            const appareil = await gardien.reconnaitre(u, jeton, s.userAgent ?? null);
            if (appareil.bloqueLe) throw new APIError("FORBIDDEN", { code: "APPAREIL_BLOQUE", message: "Appareil bloqué" });
            const parCle = ctx.path === "/cle/entrer";
            const pourMotDePasse = ctx.path === "/oubli/verifier";
            // Un code reçu par e-mail ne vaut jamais le double facteur, même sur un appareil connu.
            const prouvee = parCle || (!pourMotDePasse && appareil.deConfiance);
            const preuve: Partial<Session> = {
              appareilId: appareil.id,
              prouvee,
              pourMotDePasse,
              // Le mot de passe seul ne suffit pas à modifier un compte protégé.
              prouveeLe: parCle || !u.protegeLe ? new Date() : null,
            };
            return { data: { ...s, ...preuve } };
          },
        },
      },
    },
    plugins: [
      porte(gardien, cles),
      // Sert seulement à un employé qui ajoute un e-mail à son compte.
      emailOTP({
        changeEmail: { enabled: true },
        expiresIn: DUREE_CODE,
        storeOTP: "hashed",
        sendVerificationOTP: async ({ email, otp }) => messager.email(email, "Votre code de vérification", texteCode(otp)),
      }),
      phoneNumber({
        expiresIn: DUREE_CODE,
        phoneNumberValidator: (numero) => normaliserTelephone(numero) === numero,
        sendOTP: ({ phoneNumber: numero, code }, ctx) =>
          messager.telephone(numero, texteCode(code), ctx?.headers?.get("x-canal") === "sms" ? "sms" : "whatsapp"),
        // Seul un employé attendu arrive jusqu'ici : voir `laisserPasser`.
        signUpOnVerification: { getTempEmail: (numero) => `${numero.slice(1)}${SANS_EMAIL}`, getTempName: (numero) => numero },
        callbackOnVerification: async ({ phoneNumber: numero, user: u }) => {
          if (u.name !== numero) return;
          const nom = await employeAvecAcces(base, numero);
          if (nom) await base.update(schema.user).set({ name: nom }).where(eq(schema.user.id, u.id));
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email") return exemple ? undefined : compterEntree(ctx, gardien);
        if (ctx.path?.startsWith("/email-otp/")) {
          const s = await getSessionFromCtx(ctx);
          if (s) await exigerSessionOuverte(gardien, s);
          if (s && (await gardien.aMotDePasse(s.user.id))) throw new APIError("CONFLICT", { message: "Ce compte a déjà un e-mail" });
        }
        if (!ctx.path?.startsWith("/phone-number/")) return;
        const s = await getSessionFromCtx(ctx);
        if (s) {
          await exigerSessionOuverte(gardien, s);
          laisserAssocier(ctx, s.user);
        } else await laisserPasser(ctx, gardien);
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email" || exemple) return;
        const { email, cleEssais, rang } = (ctx.context as { entree?: Entree }).entree ?? {};
        if (!email || !cleEssais) return;
        if (!(ctx.context.returned instanceof APIError)) await oublierEssais(base, cleEssais);
        else if (rang === ESSAIS.max) {
          const u = await ctx.context.internalAdapter.findUserByEmail(email);
          const complet = u && (await gardien.lire(u.user.id));
          if (complet) await gardien.prevenir(complet, "essais.bloques");
        }
      }),
    },
  });
}

type Contexte = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];
interface Entree {
  email: string;
  cleEssais: string;
  rang: number;
}

/**
 * Cinq erreurs bloquent quinze minutes, mais seulement l'appareil fautif : un
 * inconnu qui s'acharne n'empêche jamais le propriétaire d'entrer chez lui.
 * On entre avec l'e-mail ou le numéro, et la réponse est la même si le compte n'existe pas.
 */
async function compterEntree(ctx: Contexte, gardien: Gardien) {
  const { base } = gardien;
  const saisie = String(ctx.body?.email ?? "").trim().toLowerCase();
  const numero = saisie.includes("@") ? null : normaliserTelephone(saisie);
  const [u] = await base
    .select()
    .from(schema.user)
    .where(numero ? eq(schema.user.phoneNumber, numero) : eq(schema.user.email, saisie));
  const email = u?.email ?? (numero ? `${numero.slice(1)}${SANS_EMAIL}` : saisie);
  const appareil = u && (await gardien.appareilConnu(u.id, ctx.getCookie(COOKIE_APPAREIL)));
  const connu = appareil?.deConfiance === true;
  const cleEssais = `entree:${email}:${connu ? appareil.id : adresseIp(ctx.headers)}`;
  const rang = await prendreEssai(base, cleEssais);
  const commun = connu ? 1 : await prendreEssai(base, `entree:${email}:inconnus`, { max: 50, duree: HEURE });
  if (rang === null || commun === null)
    throw new APIError("TOO_MANY_REQUESTS", { code: "BLOQUE", message: "Trop d’erreurs. Attendez 15 minutes." });
  return { context: { body: { ...ctx.body, email }, context: { ...ctx.context, entree: { email, cleEssais, rang } satisfies Entree } } };
}

/** Tant que la session n'est pas prouvée, aucune adresse de connexion ne modifie le compte. */
async function exigerSessionOuverte(gardien: Gardien, s: { session: { id: string }; user: { id: string } }) {
  const u = await gardien.lire(s.user.id);
  const [complete] = await gardien.base.select().from(schema.session).where(eq(schema.session.id, s.session.id));
  if (!u || !complete || (await gardien.blocageDe(u, complete)))
    throw new APIError("FORBIDDEN", { code: "SESSION_BLOQUEE", message: "Terminez d’abord la connexion" });
}

/** Chaque message coûte de l'argent : aucun envoi sans compte dont l'e-mail est vérifié. */
function laisserAssocier(ctx: Contexte, u: { emailVerified: boolean; phoneNumberVerified?: boolean }) {
  if (!u.emailVerified) throw new APIError("FORBIDDEN", { message: "Vérifiez d’abord votre e-mail" });
  // Un numéro vérifié ne se remplace pas ici : le changement attend 48 heures, voir les routes de sécurité.
  if (u.phoneNumberVerified) throw new APIError("FORBIDDEN", { message: "Ce compte a déjà un numéro" });
  if (ctx.path === "/phone-number/verify" && ctx.body?.updatePhoneNumber !== true)
    throw new APIError("BAD_REQUEST", { message: "Demande incomplète" });
}

/** Sans compte ouvert, seul un employé à qui un accès a été donné reçoit un code. */
async function laisserPasser(ctx: Contexte, gardien: Gardien) {
  const { base } = gardien;
  const numero = String(ctx.body?.phoneNumber);
  const [u] = await base.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.phoneNumber, numero));
  if (u && (await gardien.aMotDePasse(u.id)))
    throw new APIError("CONFLICT", { code: "COMPTE_AVEC_EMAIL", message: "Entrez avec votre e-mail" });
  if (!(await employeAvecAcces(base, numero)))
    throw new APIError("FORBIDDEN", { code: "AUCUN_ACCES", message: "Aucun accès pour ce numéro" });
}
