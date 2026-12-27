import { and, eq, gt, lt, sql } from "drizzle-orm";

import type { Base } from "../base.ts";
import { essai } from "../schema.ts";

export const MINUTE = 60_000;
export const HEURE = 60 * MINUTE;

/** Cinq erreurs, puis quinze minutes d'attente. */
export const ESSAIS = { max: 5, duree: 15 * MINUTE };

/**
 * Compte un essai AVANT de le vérifier : cent essais lancés au même instant ne
 * passent donc pas ensemble. Rend le rang de l'essai, ou null s'il est refusé.
 * Le délai repart à chaque essai accepté, jamais à un essai refusé.
 */
export async function prendreEssai(base: Base, cle: string, { max, duree } = ESSAIS): Promise<number | null> {
  const fin = new Date(Date.now() + duree);
  const [e] = await base
    .insert(essai)
    .values({ cle, nombre: 1, finLe: fin })
    .onConflictDoUpdate({
      target: essai.cle,
      set: {
        nombre: sql`case when ${essai.finLe} < now() then 1 else ${essai.nombre} + 1 end`,
        finLe: sql`case when ${essai.finLe} < now() or ${essai.nombre} < ${max} then excluded.fin_le else ${essai.finLe} end`,
      },
    })
    .returning();
  return e!.nombre <= max ? e!.nombre : null;
}

/** Pour les envois : la fenêtre ne se prolonge pas, sinon un client honnête attendrait sans fin. */
export async function compterDansFenetre(base: Base, cle: string, max: number, duree: number): Promise<boolean> {
  const [e] = await base
    .insert(essai)
    .values({ cle, nombre: 1, finLe: new Date(Date.now() + duree) })
    .onConflictDoUpdate({
      target: essai.cle,
      set: {
        nombre: sql`case when ${essai.finLe} < now() then 1 else ${essai.nombre} + 1 end`,
        finLe: sql`case when ${essai.finLe} < now() then excluded.fin_le else ${essai.finLe} end`,
      },
    })
    .returning();
  return e!.nombre <= max;
}

export const oublierEssais = (base: Base, cle: string) => base.delete(essai).where(eq(essai.cle, cle));
export const estBloque = async (base: Base, cle: string, max = ESSAIS.max) =>
  (
    await base
      .select({ cle: essai.cle })
      .from(essai)
      .where(and(eq(essai.cle, cle), gt(essai.nombre, max - 1), gt(essai.finLe, new Date())))
  ).length > 0;
export const nettoyerEssais = (base: Base) => base.delete(essai).where(lt(essai.finLe, new Date()));
