import { and, eq, isNotNull } from "drizzle-orm";

import type { Acces, Role } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import { affectation, membre, personne, user } from "./schema.ts";

type Lecteur = Pick<Base, "select">;

/**
 * Les activités ouvertes à cette personne, avec son rôle.
 *
 * Un employé n'est pas rattaché à la main : il a prouvé que ce numéro est le
 * sien, et ce numéro porte un accès sur sa fiche. Retirer l'accès de la fiche
 * suffit donc à fermer la porte, tout de suite.
 */
export async function rolesDe(base: Lecteur, utilisateurId: string): Promise<Map<string, Role>> {
  const donnes = await base
    .select({ id: affectation.entrepriseId, acces: affectation.acces })
    .from(user)
    .innerJoin(personne, eq(personne.telephone, user.phoneNumber))
    .innerJoin(affectation, eq(affectation.personneId, personne.id))
    .where(and(eq(user.id, utilisateurId), eq(user.phoneNumberVerified, true), isNotNull(affectation.acces)));
  const possedees = await base.select({ id: membre.entrepriseId }).from(membre).where(eq(membre.utilisateurId, utilisateurId));
  const roles = new Map<string, Role>(donnes.map((d) => [d.id, d.acces as Acces]));
  for (const p of possedees) roles.set(p.id, "proprietaire");
  return roles;
}

/** Le nom inscrit sur la fiche, si ce numéro a un accès quelque part. */
export async function employeAvecAcces(base: Lecteur, telephone: string): Promise<string | null> {
  const [p] = await base
    .select({ nom: personne.nom })
    .from(personne)
    .innerJoin(affectation, eq(affectation.personneId, personne.id))
    .where(and(eq(personne.telephone, telephone), isNotNull(affectation.acces)))
    .limit(1);
  return p?.nom ?? null;
}
