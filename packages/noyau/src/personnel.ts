import { z } from "zod";

import { normaliserTelephone } from "./telephone.ts";

/**
 * Le personnel est commun à toutes les activités d'un compte.
 *
 * Une personne a une seule fiche. Une affectation dit où elle travaille et à
 * quel poste. Un module métier ajoute ses propres informations (le permis d'un
 * chauffeur, par exemple) en pointant vers cette fiche, sans jamais la recopier.
 */
export const schemaPersonne = z
  .object({
    nom: z.string().trim().min(1).max(120),
    telephone: z
      .string()
      .refine((t) => normaliserTelephone(t) === t, "Numéro mobile mal écrit")
      .nullable(),
    affectations: z.array(z.object({ entrepriseId: z.uuid(), poste: z.string().trim().min(1).max(80) })).min(1).max(50),
    /** Une seule activité paie la personne, même si elle travaille dans plusieurs. */
    payeePar: z.uuid(),
  })
  .refine((p) => new Set(p.affectations.map((a) => a.entrepriseId)).size === p.affectations.length, "Une activité est citée deux fois")
  .refine((p) => p.affectations.some((a) => a.entrepriseId === p.payeePar), "L’activité qui paie doit être une activité où la personne travaille");

export type Personne = z.infer<typeof schemaPersonne> & { id: string };
