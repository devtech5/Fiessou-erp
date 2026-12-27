import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, phoneNumber } from "better-auth/plugins";

import { normaliserTelephone } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import type { Messager } from "./messager.ts";
import * as schema from "./schema.ts";

const DUREE_CODE = 10 * 60;
const texteCode = (code: string) => `${code} est votre code Fiessou. Il est valable 10 minutes. Ne le donnez à personne.`;
const OBJETS = {
  "email-verification": "Votre code de vérification",
  "forget-password": "Changer votre mot de passe",
  "sign-in": "Votre code",
  "change-email": "Votre code",
};

/** Le compte se crée par e-mail. Le numéro s'ajoute ensuite, une fois l'e-mail vérifié. */
export function creerComptes(options: { base: Base; adresse: string; secret: string; messager: Messager }) {
  const { base, adresse, secret, messager } = options;
  return betterAuth({
    baseURL: adresse,
    secret,
    database: drizzleAdapter(base, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, revokeSessionsOnPasswordReset: true },
    // Une caisse peut rester longtemps sans réseau : la session dure 90 jours.
    session: { expiresIn: 90 * 24 * 3600, updateAge: 24 * 3600 },
    telemetry: { enabled: false },
    // On entre avec l'e-mail et le mot de passe : les autres portes restent fermées.
    disabledPaths: [
      "/sign-in/email-otp",
      "/sign-in/phone-number",
      "/phone-number/request-password-reset",
      "/phone-number/reset-password",
      "/forget-password/email-otp",
    ],
    plugins: [
      emailOTP({
        expiresIn: DUREE_CODE,
        storeOTP: "hashed",
        sendVerificationOnSignUp: true,
        sendVerificationOTP: async ({ email, otp, type }) => messager.email(email, OBJETS[type], texteCode(otp)),
      }),
      phoneNumber({
        expiresIn: DUREE_CODE,
        phoneNumberValidator: (numero) => normaliserTelephone(numero) === numero,
        sendOTP: ({ phoneNumber: numero, code }) => messager.telephone(numero, texteCode(code)),
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!ctx.path.startsWith("/phone-number/")) return;
        // Chaque message coûte de l'argent : aucun envoi sans compte dont l'e-mail est vérifié.
        const session = await getSessionFromCtx(ctx);
        if (!session) throw new APIError("UNAUTHORIZED", { message: "Connectez-vous" });
        const u = session.user as typeof session.user & { phoneNumberVerified?: boolean };
        if (!u.emailVerified) throw new APIError("FORBIDDEN", { message: "Vérifiez d’abord votre e-mail" });
        // Changer un numéro déjà vérifié demandera un parcours à part, plus prudent.
        if (u.phoneNumberVerified) throw new APIError("CONFLICT", { message: "Ce compte a déjà un numéro vérifié" });
      }),
    },
  });
}
