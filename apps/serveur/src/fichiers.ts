import { createHash } from "node:crypto";

import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";

import { FICHIER_MAX, peutVoir, typeDeFichier, type Fichier, type Operation, type Qui } from "@fiessou/noyau";

import type { Base } from "./base.ts";
import { entreprise, fichier, operation } from "./schema.ts";

/**
 * Les fichiers joints aux fiches et aux messages.
 *
 * Ils restent sur le serveur : un appareil n'en garde que le nom et
 * l'empreinte. On n'ouvre un fichier que si l'on peut lire la fiche ou le
 * message qui le porte.
 */

/** Par entreprise. */
export const QUOTA = 500 * 1024 * 1024;
const JOUR = 86_400_000;

type Transaction = Parameters<Parameters<Base["transaction"]>[0]>[0];
const cite = sql`(${operation.corps} #>> '{fichier,id}')`;
const PORTEURS = ["fiche.fichier", "message.envoye"];

export async function deposer(
  base: Base,
  d: { entrepriseId: string; id: string; utilisateurId: string; nom: string; contenu: Buffer; quota: number },
): Promise<Fichier | string> {
  const type = typeDeFichier(d.nom);
  if (!type) return "Ce format n’est pas accepté. Envoyez un PDF, une image, un document ou un tableur";
  if (d.contenu.length === 0) return "Ce fichier est vide";
  if (d.contenu.length > FICHIER_MAX) return "Ce fichier dépasse 10 Mo";
  const empreinte = createHash("sha256").update(d.contenu).digest("hex");
  return base.transaction(async (tx) => {
    await tx.select({ id: entreprise.id }).from(entreprise).where(eq(entreprise.id, d.entrepriseId)).for("update");
    // Un envoi jamais rattaché à une fiche ne prend pas de place indéfiniment.
    await tx.delete(fichier).where(
      and(
        eq(fichier.entrepriseId, d.entrepriseId),
        lt(fichier.creeLe, new Date(Date.now() - JOUR)),
        sql`NOT EXISTS (SELECT 1 FROM ${operation} WHERE ${operation.entrepriseId} = ${fichier.entrepriseId}
             AND ${inArray(operation.type, PORTEURS)} AND ${cite} = ${fichier.id}::text)`,
      ),
    );
    const [{ total } = { total: 0 }] = await tx
      .select({ total: sql<number>`coalesce(sum(${fichier.taille}), 0)::float8` })
      .from(fichier)
      .where(eq(fichier.entrepriseId, d.entrepriseId));
    if (total + d.contenu.length > d.quota) return "L’espace de fichiers de l’entreprise est plein";
    const meta = { id: d.id, nom: d.nom, type, taille: d.contenu.length, empreinte };
    const [cree] = await tx
      .insert(fichier)
      .values({ ...meta, entrepriseId: d.entrepriseId, utilisateurId: d.utilisateurId, contenu: d.contenu })
      .onConflictDoNothing()
      .returning({ id: fichier.id });
    return cree ? meta : "Ce fichier existe déjà";
  });
}

/** Une opération ne cite qu'un fichier arrivé, déposé par son auteur. Le reste vient du serveur, pas de l'appareil. */
export async function verifierFichier(tx: Transaction, entrepriseId: string, utilisateurId: string, op: Operation): Promise<string | null> {
  const cible = op.type === "fiche.fichier" || op.type === "message.envoye" ? op.corps.fichier : null;
  if (!cible) return null;
  const [f] = await tx
    .select({ nom: fichier.nom, type: fichier.type, taille: fichier.taille, empreinte: fichier.empreinte })
    .from(fichier)
    .where(and(eq(fichier.entrepriseId, entrepriseId), eq(fichier.id, cible.id), eq(fichier.utilisateurId, utilisateurId)));
  if (!f) return "Ce fichier n’est pas arrivé au serveur. Joignez-le de nouveau";
  Object.assign(cible, f);
  return null;
}

export async function lireFichier(base: Base, entrepriseId: string, id: string, qui: Qui) {
  const [porteur] = await base
    .select({ type: operation.type, corps: operation.corps })
    .from(operation)
    .where(and(eq(operation.entrepriseId, entrepriseId), inArray(operation.type, PORTEURS), sql`${cite} = ${id}`))
    .limit(1);
  if (!porteur) return null;
  let juge = porteur;
  if (porteur.type === "fiche.fichier") {
    // Les personnes concernées ont pu changer depuis : la dernière version de la fiche décide.
    const { ficheId } = porteur.corps as { ficheId: string };
    const [derniere] = await base
      .select({ type: operation.type, corps: operation.corps })
      .from(operation)
      .where(
        and(
          eq(operation.entrepriseId, entrepriseId),
          inArray(operation.type, ["fiche.creee", "fiche.modifiee", "fiche.retiree"]),
          sql`(${operation.corps} #>> '{ficheId}') = ${ficheId}`,
        ),
      )
      .orderBy(desc(operation.rang))
      .limit(1);
    if (!derniere || derniere.type === "fiche.retiree") return null;
    juge = derniere;
  } else {
    const messageRetire = await base
      .select({ id: operation.id })
      .from(operation)
      .where(
        and(
          eq(operation.entrepriseId, entrepriseId),
          eq(operation.type, "message.retire"),
          sql`(${operation.corps} #>> '{messageId}') IN (SELECT o.id::text FROM operation o
              WHERE o.entreprise_id = ${entrepriseId} AND o.type = 'message.envoye' AND o.corps #>> '{fichier,id}' = ${id})`,
        ),
      )
      .limit(1);
    if (messageRetire.length > 0) return null;
  }
  if (!peutVoir(qui, juge)) return null;
  const [f] = await base
    .select()
    .from(fichier)
    .where(and(eq(fichier.entrepriseId, entrepriseId), eq(fichier.id, id)));
  return f ?? null;
}
