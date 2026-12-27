import { z } from "zod";

import { ACCES, type Acces } from "./droits.ts";
import { schemaTelephone } from "./telephone.ts";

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
    /** Avec un accès, c'est aussi son identifiant : elle entre avec un code reçu sur ce numéro. */
    telephone: schemaTelephone.nullable(),
    affectations: z
      .array(
        z.object({
          entrepriseId: z.uuid(),
          poste: z.string().trim().min(1).max(80),
          /** Le service, dans une entreprise qui en a plusieurs. */
          service: z
            .string()
            .trim()
            .max(80)
            .transform((v) => v || null)
            .nullable()
            .default(null),
          /** Null : elle travaille là, mais n'ouvre pas l'application. */
          acces: z
            .enum(Object.keys(ACCES) as [Acces, ...Acces[]])
            .nullable()
            .default(null),
        }),
      )
      .min(1)
      .max(50),
    /** Une seule activité paie la personne, même si elle travaille dans plusieurs. */
    payeePar: z.uuid(),
    /** Par mois, en francs. */
    salaire: z.int().min(0).max(1_000_000_000).nullable().default(null),
  })
  .refine((p) => new Set(p.affectations.map((a) => a.entrepriseId)).size === p.affectations.length, "Une activité est citée deux fois")
  .refine((p) => p.telephone || p.affectations.every((a) => !a.acces), "Il faut un numéro mobile pour donner un accès")
  .refine(
    (p) => p.affectations.some((a) => a.entrepriseId === p.payeePar),
    "L’activité qui paie doit être une activité où la personne travaille",
  );

export type Personne = z.infer<typeof schemaPersonne> & { id: string };
