import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";

import type { Securite } from "@fiessou/noyau";

import { api } from "./api.ts";
import { DEMO } from "./demo.ts";

/**
 * L'empreinte ou le visage, par une clé d'accès. L'image du doigt ne quitte
 * jamais l'appareil : Fiessou ne reçoit qu'une signature.
 */
export const empreintePossible = () => !DEMO && browserSupportsWebAuthn();

const traduire = (e: unknown): never => {
  if (e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED")
    throw new Error("Cet appareil est déjà enregistré sur votre compte.");
  if (e instanceof Error && (e.name === "NotAllowedError" || e instanceof WebAuthnError))
    throw new Error("Rien n’a été lu. Réessayez, ou choisissez un autre moyen.");
  throw e;
};

export async function entrerParEmpreinte() {
  const { ouverture, options } = await api.optionsEntreeCle();
  await api.entrerParCle(ouverture, await startAuthentication({ optionsJSON: options }).catch(traduire));
}
export async function prouverParEmpreinte(): Promise<Securite> {
  return api.securite.prouver({ cle: await startAuthentication({ optionsJSON: await api.securite.optionsPreuve() }).catch(traduire) });
}
export async function ajouterEmpreinte(nom: string): Promise<Securite> {
  return api.securite.ajouterCle(await startRegistration({ optionsJSON: await api.securite.optionsCle() }).catch(traduire), nom);
}
