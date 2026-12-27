import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

import { jugerMotDePasse } from "@fiessou/noyau";

import type { Cles } from "./cles.ts";
import { nouveauJeton } from "./coffre.ts";
import { garder, reprendre } from "./codes.ts";
import { compterDansFenetre, HEURE, MINUTE } from "./essais.ts";
import { sansEmail, type Gardien } from "./gardien.ts";

const email = z.email().max(200).transform((e) => e.toLowerCase());
const code = z.string().regex(/^\d{6}$/);
const nom = z.string().trim().min(1).max(120);
const texteCode = (c: string) => `${c} est votre code Fiessou. Il est valable 10 minutes. Ne le donnez à personne.`;
const mauvais = (code: string, message: string) => new APIError("BAD_REQUEST", { code, message });

/** L'adresse d'où vient la demande. Le proxy ajoute la vraie en dernier : le début de la liste s'invente. */
export const adresseIp = (entetes: Headers | undefined) => entetes?.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "locale";

type Contexte = Pick<GenericEndpointContext, "context" | "headers">;

/** Les entrées propres à Fiessou : inscription pas à pas, mot de passe oublié, empreinte ou visage. */
export function porte(gardien: Gardien, cles: Cles) {
  const { base, messager } = gardien;
  const ouvrirSession = async (ctx: GenericEndpointContext, id: string) => {
    const session = await ctx.context.internalAdapter.createSession(id);
    const user = await ctx.context.internalAdapter.findUserById(id);
    if (!session || !user) throw new APIError("UNAUTHORIZED");
    await setSessionCookie(ctx, { session, user });
    return ctx.json({ ok: true });
  };
  const compteA = async (ctx: Contexte, adresse: string) => {
    const trouve = await ctx.context.internalAdapter.findUserByEmail(adresse, { includeAccounts: true });
    return trouve?.accounts.some((a) => a.providerId === "credential" && a.password) ? trouve.user : null;
  };
  /** Un envoi coûte de l'argent, et la réponse ne doit pas dire, même par sa lenteur, si le compte existe. */
  const envoyer = (p: Promise<unknown>) => void p.catch((e) => console.error("Message non envoyé", e));
  const limiterIp = async (ctx: Contexte, usage: string) => {
    if (!gardien.exemple && !(await compterDansFenetre(base, `ip:${usage}:${adresseIp(ctx.headers)}`, 60, HEURE)))
      throw new APIError("TOO_MANY_REQUESTS", { message: "Trop de demandes" });
  };

  return {
    id: "porte",
    endpoints: {
      demanderInscription: createAuthEndpoint("/inscription/code", { method: "POST", body: z.object({ email }) }, async (ctx) => {
        const adresse = ctx.body.email;
        if (sansEmail(adresse)) throw mauvais("INVALID_EMAIL", "Adresse refusée");
        await limiterIp(ctx, "inscription");
        const c = await gardien.code("inscription", adresse);
        if (!c) throw new APIError("TOO_MANY_REQUESTS", { message: "Trop de codes demandés" });
        const existe = await ctx.context.internalAdapter.findUserByEmail(adresse);
        envoyer(
          existe
            ? messager.email(
                adresse,
                "Vous avez déjà un compte Fiessou",
                "Quelqu’un vient d’essayer de créer un compte avec cette adresse, qui en a déjà un. Si c’est vous, choisissez « Se connecter ». Sinon, ne faites rien.",
              )
            : messager.email(adresse, "Votre code de vérification", texteCode(c)),
        );
        return ctx.json({ ok: true });
      }),
      verifierInscription: createAuthEndpoint("/inscription/verifier", { method: "POST", body: z.object({ email, code }) }, async (ctx) => {
        if (!(await gardien.verifierCode("inscription", ctx.body.email, ctx.body.code))) throw mauvais("INVALID_OTP", "Code incorrect");
        const jeton = nouveauJeton();
        await garder(base, `inscription:${gardien.coffre.empreinte("inscription", jeton)}`, ctx.body.email, 30 * MINUTE);
        return ctx.json({ jeton });
      }),
      finirInscription: createAuthEndpoint(
        "/inscription/compte",
        { method: "POST", body: z.object({ jeton: z.string().max(200), nom, email, motDePasse: z.string().max(200) }) },
        async (ctx) => {
          const { jeton, motDePasse } = ctx.body;
          // Le mot de passe se juge avant de consommer le jeton : on peut en essayer un autre.
          const raison = jugerMotDePasse(motDePasse, ctx.body);
          if (raison) throw mauvais("MOT_DE_PASSE_FAIBLE", raison);
          const adresse = await reprendre(base, `inscription:${gardien.coffre.empreinte("inscription", jeton)}`);
          if (!adresse || adresse !== ctx.body.email) throw mauvais("OTP_EXPIRED", "Recommencez l’inscription");
          if (await ctx.context.internalAdapter.findUserByEmail(adresse)) throw mauvais("USER_ALREADY_EXISTS", "Compte existant");
          const u = await ctx.context.internalAdapter.createUser({ name: ctx.body.nom, email: adresse, emailVerified: true }, { method: "email" });
          await ctx.context.internalAdapter.linkAccount({
            userId: u.id,
            providerId: "credential",
            accountId: u.id,
            password: await ctx.context.password.hash(motDePasse),
          });
          return ouvrirSession(ctx, u.id);
        },
      ),
      demanderOubli: createAuthEndpoint("/oubli/code", { method: "POST", body: z.object({ email }) }, async (ctx) => {
        await limiterIp(ctx, "oubli");
        const c = await gardien.code("oubli", ctx.body.email);
        if (!c) throw new APIError("TOO_MANY_REQUESTS", { message: "Trop de codes demandés" });
        const u = await compteA(ctx, ctx.body.email);
        if (u) envoyer(messager.email(u.email, "Changer votre mot de passe", texteCode(c)));
        return ctx.json({ ok: true });
      }),
      /** Ouvre une session qui ne sert qu'à prouver le double facteur, puis à choisir un mot de passe. */
      verifierOubli: createAuthEndpoint("/oubli/verifier", { method: "POST", body: z.object({ email, code }) }, async (ctx) => {
        const bon = await gardien.verifierCode("oubli", ctx.body.email, ctx.body.code);
        const u = bon ? await compteA(ctx, ctx.body.email) : null;
        if (!u) throw mauvais("INVALID_OTP", "Code incorrect");
        return ouvrirSession(ctx, u.id);
      }),
      optionsCle: createAuthEndpoint("/cle/options", { method: "POST", body: z.object({}) }, async (ctx) => {
        await limiterIp(ctx, "cle");
        const ouverture = nouveauJeton();
        return ctx.json({ ouverture, options: await cles.optionsPreuve(`entree:${ouverture}`) });
      }),
      entrerParCle: createAuthEndpoint(
        "/cle/entrer",
        { method: "POST", body: z.object({ ouverture: z.string().max(200), reponse: z.any() }) },
        async (ctx) => {
          const id = await cles.verifier(`entree:${ctx.body.ouverture}`, ctx.body.reponse ?? {});
          if (!id) throw mauvais("CLE_REFUSEE", "Empreinte refusée");
          return ouvrirSession(ctx, id);
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
