import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, phoneNumber } from "better-auth/plugins";

import { eq } from "drizzle-orm";

import { normaliserTelephone } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import { employeAvecAcces } from "./droits.ts";
import type { Messager } from "./messager.ts";
import * as schema from "./schema.ts";

/** Adresse de remplissage d'un employé sans e-mail : le domaine « .invalid » n'existe jamais. */
const SANS_EMAIL = "@sans-email.invalid";
export const sansEmail = (email: string) => email.trim().toLowerCase().endsWith(SANS_EMAIL);

const DUREE_CODE = 10 * 60;
const texteCode = (code: string) => `${code} est votre code Fiessou. Il est valable 10 minutes. Ne le donnez à personne.`;
const OBJETS = {
  "email-verification": "Votre code de vérification",
  "forget-password": "Changer votre mot de passe",
  "sign-in": "Votre code",
  "change-email": "Votre code",
};

/**
 * Le compte se crée par e-mail ; le numéro s'ajoute ensuite, une fois l'e-mail
 * vérifié. Un employé entre avec son seul numéro, si son patron lui a donné un accès.
 */
export function creerComptes(options: { base: Base; adresse: string; secret: string; messager: Messager; sansLimite?: boolean }) {
  const { base, adresse, secret, messager } = options;
  return betterAuth({
    baseURL: adresse,
    secret,
    database: drizzleAdapter(base, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, revokeSessionsOnPasswordReset: true },
    // Une caisse peut rester longtemps sans réseau : la session dure 90 jours.
    session: { expiresIn: 90 * 24 * 3600, updateAge: 24 * 3600 },
    // La démonstration garde sa propre porte, et ses personnages entrent souvent.
    ...(options.sansLimite && { rateLimit: { enabled: false } }),
    telemetry: { enabled: false },
    // Un propriétaire entre toujours avec son mot de passe : un code reçu ne suffit pas.
    disabledPaths: [
      "/sign-in/email-otp",
      "/sign-in/phone-number",
      "/phone-number/request-password-reset",
      "/phone-number/reset-password",
      "/forget-password/email-otp",
    ],
    plugins: [
      emailOTP({
        changeEmail: { enabled: true },
        expiresIn: DUREE_CODE,
        storeOTP: "hashed",
        sendVerificationOnSignUp: true,
        sendVerificationOTP: async ({ email, otp, type }) => messager.email(email, OBJETS[type], texteCode(otp)),
      }),
      phoneNumber({
        expiresIn: DUREE_CODE,
        phoneNumberValidator: (numero) => normaliserTelephone(numero) === numero,
        sendOTP: ({ phoneNumber: numero, code }) => messager.telephone(numero, texteCode(code)),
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
        if (ctx.path === "/sign-up/email" && sansEmail(String(ctx.body?.email)))
          throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Adresse refusée" });
        if (ctx.path === "/email-otp/request-email-change" || ctx.path === "/email-otp/change-email") {
          const s = await getSessionFromCtx(ctx);
          if (s && (await aMotDePasse(ctx, s.user.id))) throw new APIError("CONFLICT", { message: "Ce compte a déjà un e-mail" });
        }
        if (!ctx.path?.startsWith("/phone-number/")) return;
        const session = await getSessionFromCtx(ctx);
        if (session) await laisserAssocier(ctx, session.user);
        else await laisserPasser(ctx, base);
      }),
      after: createAuthMiddleware(async (ctx) => {
        // Un numéro remplacé se signale toujours, au cas où ce ne serait pas le propriétaire.
        if (ctx.path !== "/phone-number/verify" || !ctx.body?.motDePasse || ctx.context.returned instanceof APIError) return;
        const s = await getSessionFromCtx(ctx);
        if (s)
          await messager.email(
            s.user.email,
            "Votre numéro a changé",
            `Le numéro de votre compte Fiessou est maintenant le ${ctx.body.phoneNumber}. Si ce n’est pas vous, changez tout de suite votre mot de passe.`,
          );
      }),
    },
  });
}

type Contexte = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

const aMotDePasse = async (ctx: Contexte, id: string) => (await ctx.context.internalAdapter.findCredentialAccount(id))?.password ?? null;

/** Chaque message coûte de l'argent : aucun envoi sans compte dont l'e-mail est vérifié. */
async function laisserAssocier(ctx: Contexte, u: { id: string; emailVerified: boolean; phoneNumberVerified?: boolean }) {
  if (!u.emailVerified) throw new APIError("FORBIDDEN", { message: "Vérifiez d’abord votre e-mail" });
  if (ctx.path === "/phone-number/verify" && ctx.body?.updatePhoneNumber !== true)
    throw new APIError("BAD_REQUEST", { message: "Demande incomplète" });
  if (!u.phoneNumberVerified) return;
  // Une session restée ouverte ne suffit pas pour remplacer un numéro : il faut aussi le mot de passe.
  const hash = await aMotDePasse(ctx, u.id);
  const password = ctx.body?.motDePasse;
  if (!hash || typeof password !== "string" || !(await ctx.context.password.verify({ hash, password })))
    throw new APIError("FORBIDDEN", { code: "INVALID_PASSWORD", message: "Mot de passe incorrect" });
}

/** Sans compte ouvert, seul un employé à qui un accès a été donné reçoit un code. */
async function laisserPasser(ctx: Contexte, base: Base) {
  const numero = String(ctx.body?.phoneNumber);
  const [u] = await base.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.phoneNumber, numero));
  if (u && (await aMotDePasse(ctx, u.id)))
    throw new APIError("CONFLICT", { code: "COMPTE_AVEC_EMAIL", message: "Entrez avec votre e-mail" });
  if (!(await employeAvecAcces(base, numero)))
    throw new APIError("FORBIDDEN", { code: "AUCUN_ACCES", message: "Aucun accès pour ce numéro" });
}
