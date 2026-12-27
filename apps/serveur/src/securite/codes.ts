import { randomUUID } from "node:crypto";

import { and, eq, gt } from "drizzle-orm";

import type { Base } from "../base.ts";
import { verification } from "../schema.ts";
import { chiffresAuHasard, pareils, type Coffre } from "./coffre.ts";
import { compterDansFenetre, HEURE, MINUTE, oublierEssais, prendreEssai } from "./essais.ts";

export const DUREE_CODE = 10 * MINUTE;

/** Une valeur gardée un moment, lue une seule fois. */
export async function garder(base: Base, cible: string, valeur: string, duree: number) {
  await base.delete(verification).where(eq(verification.identifier, cible));
  await base.insert(verification).values({ id: randomUUID(), identifier: cible, value: valeur, expiresAt: new Date(Date.now() + duree) });
}
export async function reprendre(base: Base, cible: string): Promise<string | null> {
  const [v] = await base.delete(verification).where(eq(verification.identifier, cible)).returning();
  return v && v.expiresAt > new Date() ? v.value : null;
}

/** Un code à 6 chiffres pour cet usage et cette cible, ou null après cinq envois dans l'heure. */
export async function creerCode(base: Base, coffre: Coffre, usage: string, cible: string): Promise<string | null> {
  const cle = `code:${usage}:${cible}`;
  if (!(await compterDansFenetre(base, `envoi:${cle}`, 5, HEURE))) return null;
  const code = chiffresAuHasard(6);
  await garder(base, cle, coffre.empreinte(cle, code), DUREE_CODE);
  await oublierEssais(base, cle);
  return code;
}

/** Cinq essais par code. Un bon code ne sert qu'une fois. */
export async function verifierCode(base: Base, coffre: Coffre, usage: string, cible: string, code: string): Promise<boolean> {
  const cle = `code:${usage}:${cible}`;
  if ((await prendreEssai(base, cle)) === null) return false;
  const [v] = await base
    .select()
    .from(verification)
    .where(and(eq(verification.identifier, cle), gt(verification.expiresAt, new Date())));
  if (!v || !pareils(v.value, coffre.empreinte(cle, code))) return false;
  return (await base.delete(verification).where(eq(verification.id, v.id)).returning()).length === 1;
}
