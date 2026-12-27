import { z } from "zod";

/**
 * Rend un numéro au format international, ou null s'il ne peut pas recevoir de code.
 *
 * Sans indicatif, le numéro est ivoirien : dix chiffres, et 01, 05 ou 07 pour
 * un mobile. Un numéro fixe est refusé, car il ne reçoit pas de message.
 */
export function normaliserTelephone(saisie: string): string | null {
  const propre = saisie.replace(/[\s.()-]/g, "").replace(/^00/, "+");
  if (/^0[157]\d{8}$/.test(propre)) return `+225${propre}`;
  if (propre.startsWith("+225")) return /^\+2250[157]\d{8}$/.test(propre) ? propre : null;
  return /^\+[1-9]\d{7,14}$/.test(propre) ? propre : null;
}

export const schemaTelephone = z.string().refine((t) => normaliserTelephone(t) === t, "Numéro mobile mal écrit");
