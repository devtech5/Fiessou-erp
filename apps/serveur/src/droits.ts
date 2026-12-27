import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import { peutNoter, type Collegue, type Role } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import { affectation, membre, personne, user } from "./schema.ts";

type Lecteur = Pick<Base, "select">;

/** Ce qu'une personne est dans une activité : son rôle, et sa fiche si elle fait partie du personnel. */
export interface Place {
  role: Role;
  moi: Collegue | null;
}

/**
 * Les activités ouvertes à cette personne, avec son rôle.
 *
 * Un employé n'est pas rattaché à la main : il a prouvé que ce numéro est le
 * sien, et ce numéro porte un accès sur sa fiche. Retirer l'accès de la fiche
 * suffit donc à fermer la porte, tout de suite.
 */
export async function rolesDe(base: Lecteur, utilisateurId: string): Promise<Map<string, Place>> {
  const fiches = await base
    .select({ personne, affectation })
    .from(user)
    .innerJoin(personne, eq(personne.telephone, user.phoneNumber))
    .innerJoin(affectation, eq(affectation.personneId, personne.id))
    .where(and(eq(user.id, utilisateurId), eq(user.phoneNumberVerified, true)));
  const possedees = await base.select({ id: membre.entrepriseId }).from(membre).where(eq(membre.utilisateurId, utilisateurId));
  const places = new Map<string, Place>();
  for (const f of fiches)
    if (f.affectation.acces) places.set(f.affectation.entrepriseId, { role: f.affectation.acces, moi: versCollegue(f) });
  for (const p of possedees) {
    const fiche = fiches.find((f) => f.affectation.entrepriseId === p.id);
    places.set(p.id, { role: "proprietaire", moi: fiche ? versCollegue(fiche) : null });
  }
  return places;
}

/** Un collègue, et s'il peut ouvrir Fiessou : on n'écrit pas à qui ne peut pas lire. */
export type Equipier = Collegue & { ouvert: boolean };

const versCollegue = (f: { personne: typeof personne.$inferSelect; affectation: typeof affectation.$inferSelect }): Collegue => ({
  id: f.personne.id,
  nom: f.personne.nom,
  poste: f.affectation.poste,
  service: f.affectation.service,
  payeeIci: f.personne.payeePar === f.affectation.entrepriseId,
});

export async function lireEquipe(base: Lecteur, entrepriseId: string): Promise<Equipier[]> {
  const fiches = await base
    .select({ personne, affectation })
    .from(affectation)
    .innerJoin(personne, eq(personne.id, affectation.personneId))
    .where(eq(affectation.entrepriseId, entrepriseId))
    .orderBy(asc(personne.nom), asc(personne.id));
  return fiches.map((f) => ({ ...versCollegue(f), ouvert: f.affectation.acces !== null }));
}

/** Les comptes des employés qui n'encaissent jamais ici : leurs appareils ne comptent pas dans le partage du stock. */
export async function quiNeVendPas(base: Lecteur, entrepriseId: string): Promise<Set<string>> {
  const donnes = await base
    .select({ id: user.id, acces: affectation.acces })
    .from(affectation)
    .innerJoin(personne, eq(personne.id, affectation.personneId))
    .innerJoin(user, eq(user.phoneNumber, personne.telephone))
    .leftJoin(membre, and(eq(membre.entrepriseId, affectation.entrepriseId), eq(membre.utilisateurId, user.id)))
    .where(and(eq(affectation.entrepriseId, entrepriseId), isNull(membre.utilisateurId)));
  return new Set(donnes.filter((d) => !d.acces || !peutNoter(d.acces, "vente")).map((d) => d.id));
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
