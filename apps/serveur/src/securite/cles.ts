import { and, eq } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";

import { cleAcces } from "../schema.ts";
import { garder, reprendre } from "./codes.ts";
import { MINUTE } from "./essais.ts";
import { sansEmail, type Gardien, type Utilisateur } from "./gardien.ts";

/**
 * Les clés d'accès (WebAuthn). L'appareil vérifie l'empreinte ou le visage ;
 * Fiessou ne reçoit qu'une signature, valable pour cette adresse seulement. Un
 * faux site ne peut donc rien en faire.
 */
export function creerCles({ base }: Gardien, adresse: string) {
  const { hostname: rpID, origin } = new URL(adresse);
  const cible = (ouverture: string) => `defi:${ouverture}`;
  const transportsDe = (c: { transports: string[] }) => c.transports as AuthenticatorTransport[];

  return {
    /** Chaque défi ne sert qu'une fois. */
    async optionsAjout(u: Utilisateur, ouverture: string) {
      const dejaLa = await base.select().from(cleAcces).where(eq(cleAcces.utilisateurId, u.id));
      const options = await generateRegistrationOptions({
        rpName: "Fiessou",
        rpID,
        userID: new TextEncoder().encode(u.id),
        userName: sansEmail(u.email) ? (u.phoneNumber ?? u.name) : u.email,
        userDisplayName: u.name,
        attestationType: "none",
        excludeCredentials: dejaLa.map((c) => ({ id: c.id, transports: transportsDe(c) })),
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      });
      await garder(base, cible(`ajout:${ouverture}`), options.challenge, 5 * MINUTE);
      return options;
    },
    async ajouter(u: Utilisateur, ouverture: string, reponse: RegistrationResponseJSON, nom: string): Promise<boolean> {
      const defi = await reprendre(base, cible(`ajout:${ouverture}`));
      if (!defi) return false;
      const { verified, registrationInfo } = await verifyRegistrationResponse({
        response: reponse,
        expectedChallenge: defi,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      }).catch(() => ({ verified: false, registrationInfo: undefined }));
      if (!verified || !registrationInfo) return false;
      const { id, publicKey, counter, transports } = registrationInfo.credential;
      const ajoutee = await base
        .insert(cleAcces)
        .values({
          id,
          utilisateurId: u.id,
          nom,
          clePublique: Buffer.from(publicKey).toString("base64url"),
          compteur: counter,
          transports: transports ?? [],
        })
        .onConflictDoNothing()
        .returning();
      return ajoutee.length === 1;
    },
    /** Sans personne donnée, l'appareil propose lui-même les comptes qu'il connaît. */
    async optionsPreuve(ouverture: string, utilisateurId?: string) {
      const cles = utilisateurId ? await base.select().from(cleAcces).where(eq(cleAcces.utilisateurId, utilisateurId)) : [];
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: "required",
        allowCredentials: cles.map((c) => ({ id: c.id, transports: transportsDe(c) })),
      });
      await garder(base, cible(`preuve:${ouverture}`), options.challenge, 5 * MINUTE);
      return options;
    },
    /** Rend l'identifiant du propriétaire de la clé, ou null. */
    async verifier(ouverture: string, reponse: AuthenticationResponseJSON, utilisateurId?: string): Promise<string | null> {
      const defi = await reprendre(base, cible(`preuve:${ouverture}`));
      const [c] = await base
        .select()
        .from(cleAcces)
        .where(and(eq(cleAcces.id, String(reponse.id)), utilisateurId ? eq(cleAcces.utilisateurId, utilisateurId) : undefined));
      if (!defi || !c) return null;
      const { verified, authenticationInfo } = await verifyAuthenticationResponse({
        response: reponse,
        expectedChallenge: defi,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: { id: c.id, publicKey: Buffer.from(c.clePublique, "base64url"), counter: c.compteur, transports: transportsDe(c) },
      }).catch(() => ({ verified: false, authenticationInfo: undefined }));
      if (!verified || !authenticationInfo) return null;
      await base.update(cleAcces).set({ compteur: authenticationInfo.newCounter }).where(eq(cleAcces.id, c.id));
      return c.utilisateurId;
    },
  };
}
export type Cles = ReturnType<typeof creerCles>;
