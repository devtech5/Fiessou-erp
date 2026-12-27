import { z } from "zod";

import { id, montant, MOYENS, numero, texte } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Operation } from "../operations.ts";
import type { Entreprise } from "../profil.ts";
import { completer, type Extension } from "./extension.ts";

/**
 * La journée d'une caisse, reprise de Holy Suite : un fond au départ, un
 * comptage par coupure à la fin, et l'écart avec ce que la caisse attendait.
 * Chaque appareil est une caisse et ne clôture que la sienne.
 */

/** Billets et pièces en francs CFA. */
export const COUPURES = [10_000, 5000, 2000, 1000, 500, 250, 200, 100, 50, 25, 10, 5] as const;
export const ECART_CAISSE = "Écart de caisse";

const coupure = z.object({ valeur: z.literal([...COUPURES]), nombre: z.int().min(0).max(100_000) });
export type Coupure = z.infer<typeof coupure>;
export const totalCoupures = (coupures: readonly Coupure[]) => coupures.reduce((s, c) => s + c.valeur * c.nombre, 0);

export const corpsCloture = {
  "caisse.ouverte": z.object({ sessionId: id, fond: montant }),
  "caisse.cloturee": z
    .object({
      sessionId: id,
      numero,
      fond: montant,
      /** Le fond, plus les espèces reçues, moins les espèces sorties. */
      attendu: z.int().min(-1_000_000_000_000).max(1_000_000_000_000),
      compte: montant,
      coupures: z.array(coupure).max(COUPURES.length),
      encaisse: z.array(z.object({ nom: z.string().max(40), montant: z.int() })).max(20),
      ventes: z.int().min(0),
      note: texte,
    })
    .refine((c) => totalCoupures(c.coupures) === c.compte, "Le total compté ne correspond pas aux coupures"),
} as const;
type Cloturee = z.output<(typeof corpsCloture)["caisse.cloturee"]>;

/** Une personne seule compte sa caisse d'un coup d'œil. */
export const avecCloture = (e: Pick<Entreprise, "taille">) => e.taille !== "solo";

export const extensionCloture: Extension = {
  tables: {
    caisse_session: `id TEXT PRIMARY KEY, ouverture_op TEXT, ouverte_le INTEGER, fond INTEGER, cloture_op TEXT, cloturee_le INTEGER, corps TEXT`,
  },
  async appliquer(base, op) {
    if (op.type === "caisse.ouverte")
      return completer(base, "caisse_session", op.corps.sessionId, { ouverture_op: op.id, ouverte_le: op.faiteLe, fond: op.corps.fond });
    if (op.type !== "caisse.cloturee") return;
    const { sessionId, compte, attendu } = op.corps;
    await completer(base, "caisse_session", sessionId, { cloture_op: op.id, cloturee_le: op.faiteLe, corps: JSON.stringify(op.corps) });
    // Ce qui manque ou ce qui est en trop corrige la trésorerie : elle suit ce qui a été compté.
    const ecart = compte - attendu;
    if (ecart !== 0)
      await base.ecrire(`INSERT INTO fonds VALUES (?, ?, ?, ?, ?, ?)`, [
        op.id,
        ecart < 0 ? MOYENS.especes : null,
        ecart > 0 ? MOYENS.especes : null,
        Math.abs(ecart),
        ECART_CAISSE,
        op.faiteLe,
      ]);
  },
  suite: (op) =>
    op.type.startsWith("caisse.") ? { prefixe: "caisse.", champs: [[["sessionId"], (op.corps as { sessionId: string }).sessionId]] } : null,
  controler(op, _, passees) {
    const siennes = passees as Operation[];
    if (op.type === "caisse.ouverte") return siennes.length > 0 ? "Cette caisse est déjà ouverte" : null;
    if (op.type !== "caisse.cloturee") return null;
    const ouverture = siennes.find((p) => p.type === "caisse.ouverte");
    if (ouverture?.type !== "caisse.ouverte") return "Cette caisse n’a pas été ouverte";
    if (siennes.some((p) => p.type === "caisse.cloturee")) return "Cette caisse est déjà clôturée";
    return ouverture.corps.fond === op.corps.fond ? null : "Le fond de caisse ne correspond pas à l’ouverture";
  },
  numeroter: (op) => (op.type === "caisse.cloturee" ? ["compteur_cloture", "Z"] : null),
};

export interface CaisseOuverte {
  id: string;
  le: number;
  fond: number;
  attendu: number;
  encaisse: { nom: string; montant: number }[];
  ventes: number;
}
export interface Cloture extends Omit<Cloturee, "sessionId"> {
  id: string;
  ouverteLe: number | null;
  le: number;
  auteur: string | null;
}
export interface EtatCaisse {
  /** La caisse ouverte sur cet appareil, s'il y en a une. */
  ouverte: CaisseOuverte | null;
  clotures: Cloture[];
}

export async function lireCaisse(base: Base, appareil: string): Promise<EtatCaisse> {
  const [session] = await base.lire<{ id: string; le: number; fond: number }>(
    `SELECT s.id, s.ouverte_le AS le, s.fond FROM caisse_session s JOIN operation o ON o.id = s.ouverture_op
     WHERE o.appareil_id = ? AND s.cloturee_le IS NULL ORDER BY s.ouverte_le DESC LIMIT 1`,
    [appareil],
  );
  const clotures = await base.lire<{ id: string; ouverteLe: number | null; le: number; corps: string; auteur: string | null }>(
    `SELECT s.id, s.ouverte_le AS ouverteLe, s.cloturee_le AS le, s.corps, o.auteur FROM caisse_session s JOIN operation o ON o.id = s.cloture_op
     ORDER BY s.cloturee_le DESC LIMIT 100`,
  );
  return {
    ouverte: session ? { ...session, ...(await mouvements(base, appareil, session)) } : null,
    clotures: clotures.map(({ corps, ...c }) => ({ ...(JSON.parse(corps) as Cloturee), ...c })),
  };
}

const LE_GESTE = (geste: "decidee" | "annulee") =>
  `(SELECT min(g.faite_le) FROM operation g WHERE g.type = 'mobile.${geste}' AND g.refus IS NULL AND json_extract(g.corps, '$.transactionId') = t.id)`;

async function mouvements(base: Base, appareil: string, { le, fond }: { le: number; fond: number }) {
  const ecritures = await base.lire<{ genre: string; moyen: string; montant: number; n: number }>(
    `SELECT e.genre, e.moyen, sum(e.montant) AS montant, count(*) AS n FROM ecriture e JOIN operation o ON o.id = e.id
     WHERE o.appareil_id = ? AND e.le >= ? AND e.genre <> 'credit' GROUP BY 1, 2`,
    [appareil, le],
  );
  const [fonds] = await base.lire<{ montant: number | null }>(
    `SELECT sum(CASE WHEN f.vers = ?1 THEN f.montant WHEN f.de = ?1 THEN -f.montant ELSE 0 END) AS montant
     FROM fonds f JOIN operation o ON o.id = f.id WHERE o.appareil_id = ?2 AND f.le >= ?3`,
    [MOYENS.especes, appareil, le],
  );
  const encaisse = new Map<string, number>();
  // Au guichet mobile money, l'argent passe quand la transaction est faite ou accordée, et repasse si elle est annulée.
  const [mobile] = await base.lire<{ montant: number | null }>(
    `SELECT sum(especes * ((faite >= ?1) - (annulee IS NOT NULL AND annulee >= ?1))) AS montant FROM (
       SELECT t.especes, CASE WHEN t.a_valider = 0 THEN t.le ELSE max(t.le, ${LE_GESTE("decidee")}) END AS faite, ${LE_GESTE("annulee")} AS annulee
       FROM mobile_transaction t JOIN operation o ON o.id = t.op_id LEFT JOIN mobile_decision d ON d.id = t.id
       WHERE o.appareil_id = ?2 AND (t.a_valider = 0 OR d.accord = 1))`,
    [le, appareil],
  );
  let especes = (fonds!.montant ?? 0) + (mobile!.montant ?? 0);
  let ventes = 0;
  for (const e of ecritures) {
    if (e.moyen === MOYENS.especes) especes += e.genre === "depense" ? -e.montant : e.montant;
    if (e.genre === "depense") continue;
    encaisse.set(e.moyen, (encaisse.get(e.moyen) ?? 0) + e.montant);
    if (e.genre === "vente") ventes += e.n;
  }
  return { attendu: fond + especes, encaisse: [...encaisse].map(([nom, montant]) => ({ nom, montant })), ventes };
}
