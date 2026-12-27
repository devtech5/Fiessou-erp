import type { Base, Valeur } from "../depot.ts";
import type { Role } from "../droits.ts";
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
  /** Ce qu'il faut relire du journal avant d'accepter cette opération. Null : rien à contrôler. */
  suite?(op: Operation): Suite | null;
  /**
   * La raison d'un refus, ou null. L'appareil contrôle avec ce qu'il sait, le
   * serveur contrôle de nouveau avec tout le journal : deux personnes hors
   * ligne ne peuvent pas décider ou payer deux fois la même chose.
   */
  controler?(op: Operation, qui: Qui, passees: readonly Passee[]): string | null;
  /** Compteur et préfixe des papiers numérotés par l'appareil, même sans réseau. */
  numeroter?(op: Operation): [compteur: string, prefixe: string] | null;
}

export interface Qui {
  role: Role;
  /** Sa fiche dans cette activité, si elle en a une. */
  personneId: string | null;
}
export const DIRECTION: readonly Role[] = ["proprietaire", "gerant"];

export interface Passee {
  id: string;
  type: string;
  corps: unknown;
  faiteLe: number;
  /** Heure du serveur, qu'aucun appareil ne peut avancer ni reculer. */
  recueLe?: Date;
}

/** Les opérations dont le type commence par `prefixe` et dont un de ces champs a cette valeur. */
export interface Suite {
  prefixe: string;
  champs: [chemin: readonly [string, ...string[]], valeur: string][];
}

/**
 * Remplit les colonnes d'une ligne sans toucher aux autres : une décision peut
 * arriver sur un appareil avant la demande, si leurs horloges diffèrent.
 */
export const completer = (base: Base, table: string, cle: string, valeurs: Record<string, Valeur>) => {
  const colonnes = Object.keys(valeurs);
  return base.ecrire(
    `INSERT INTO ${table} (id, ${colonnes.join(", ")}) VALUES (?${", ?".repeat(colonnes.length)})
     ON CONFLICT (id) DO UPDATE SET ${colonnes.map((c) => `${c} = excluded.${c}`).join(", ")}`,
    [cle, ...Object.values(valeurs)],
  );
};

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
