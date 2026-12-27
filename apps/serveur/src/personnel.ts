import { and, asc, eq, inArray, ne } from "drizzle-orm";

import type { Personne } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import type { Licences } from "./licences.ts";
import { affectation, membre, personne } from "./schema.ts";

export async function lirePersonnel(base: Base, compteId: string): Promise<Personne[]> {
  const lignes = await base
    .select()
    .from(personne)
    .innerJoin(affectation, eq(affectation.personneId, personne.id))
    .where(eq(personne.compteId, compteId))
    .orderBy(asc(personne.nom), asc(personne.id));
  const fiches = new Map<string, Personne>();
  for (const { personne: p, affectation: a } of lignes) {
    const fiche = fiches.get(p.id) ?? {
      id: p.id,
      nom: p.nom,
      telephone: p.telephone,
      payeePar: p.payeePar,
      salaire: p.salaire,
      affectations: [],
    };
    fiche.affectations.push({ entrepriseId: a.entrepriseId, poste: a.poste, service: a.service, acces: a.acces });
    fiches.set(p.id, fiche);
  }
  return [...fiches.values()];
}

/** Rend un message si la fiche est refusée. */
export async function enregistrerPersonne(
  base: Base,
  compteId: string,
  { id, affectations, ...fiche }: Personne,
  licences: Pick<Licences, "refusNouvelAcces">,
): Promise<string | null> {
  return base.transaction(async (tx) => {
    const activites = affectations.map((a) => a.entrepriseId);
    const possedees = await tx
      .select({ id: membre.entrepriseId })
      .from(membre)
      .where(and(eq(membre.utilisateurId, compteId), inArray(membre.entrepriseId, activites)));
    if (possedees.length !== activites.length) return "Une de ces activités n’est pas à vous";
    if (fiche.telephone) {
      const [autre] = await tx
        .select({ nom: personne.nom })
        .from(personne)
        .where(and(eq(personne.compteId, compteId), eq(personne.telephone, fiche.telephone), ne(personne.id, id)));
      if (autre) return `${autre.nom} a déjà ce numéro. Ouvrez sa fiche pour lui ajouter une activité.`;
    }
    const avant = await tx.select().from(affectation).where(eq(affectation.personneId, id));
    for (const a of affectations) {
      if (!a.acces || avant.some((x) => x.entrepriseId === a.entrepriseId && x.acces)) continue;
      const complet = await licences.refusNouvelAcces(tx, a.entrepriseId, id);
      if (complet) return complet;
    }
    const [ecrite] = await tx
      .insert(personne)
      .values({ id, compteId, ...fiche })
      .onConflictDoUpdate({ target: personne.id, set: fiche, setWhere: eq(personne.compteId, compteId) })
      .returning({ id: personne.id });
    if (!ecrite) return "Fiche introuvable";
    await tx.delete(affectation).where(eq(affectation.personneId, id));
    await tx.insert(affectation).values(affectations.map((a) => ({ ...a, personneId: id })));
    return null;
  });
}
