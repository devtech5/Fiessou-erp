import type { Base } from "../depot.ts";
import type { Operation } from "../operations.ts";

/**
 * Ce qu'un métier ajoute au dépôt de l'appareil.
 *
 * Ses tables sont déduites du journal, donc refaites à volonté. Une opération
 * peut arriver avant celle dont elle dépend : chaque effet s'écrit dans sa
 * propre table et se rapproche des autres à la lecture.
 */
export interface Extension {
  tables: Record<string, string>;
  appliquer(base: Base, op: Operation): Promise<void>;
}

/** Fiche réécrite en entier : la version la plus récente gagne, quel que soit l'ordre d'arrivée. */
export async function ecrireFiche(
  base: Base,
  table: string,
  cles: string[],
  op: Operation,
  valeurs: Record<string, string | number | null>,
) {
  const colonnes = [...Object.keys(valeurs), "maj_le", "maj_op"];
  const autres = colonnes.filter((c) => !cles.includes(c));
  await base.ecrire(
    `INSERT INTO ${table} (${colonnes.join(", ")}) VALUES (${colonnes.map(() => "?").join(", ")})
     ON CONFLICT (${cles.join(", ")}) DO UPDATE SET ${autres.map((c) => `${c} = excluded.${c}`).join(", ")}
     WHERE (excluded.maj_le, excluded.maj_op) > (maj_le, maj_op)`,
    [...Object.values(valeurs), op.faiteLe, op.id],
  );
}
export const MAJ = "maj_le INTEGER NOT NULL, maj_op TEXT NOT NULL";
