import { z } from "zod";

import { id, libelle, montant, numero, quantite, texte } from "../champs.ts";
import type { Base } from "../depot.ts";
import { completer, type Extension } from "./extension.ts";

/**
 * Le prix de revient d'un arrivage, repris de Holy Suite.
 *
 * Coefficient de revient = (achat + tous les frais) / achat. Chaque article
 * porte sa part des frais selon sa valeur, puis son prix de vente s'en déduit.
 */

export const DEVISES = { XOF: "Franc CFA", EUR: "Euro", USD: "Dollar", CNY: "Yuan", AED: "Dirham" } as const;
export type Devise = keyof typeof DEVISES;
export const FRAIS_COURANTS = [
  "Frais bancaires",
  "FDI",
  "AC",
  "Domiciliation",
  "Autres frais d’import",
  "Frais de douane",
  "Frais de transitaire",
  "Livraison jusqu’au magasin",
] as const;
/** Prix de vente égal au prix de revient multiplié par 1,25. */
export const COEFFICIENT_VENTE = 12_500;

export const corpsRevient = {
  "revient.enregistre": z.object({
    revientId: id,
    numero,
    reference: texte,
    fournisseur: z.string().trim().max(160).default(""),
    devise: z.enum(Object.keys(DEVISES) as [Devise, ...Devise[]]),
    /** Francs pour une unité de devise, en millièmes : 655 957 pour un euro. */
    taux: z.int().min(1).max(1_000_000_000),
    /** Points de base : 12 500 pour 1,25. */
    coefficient: z.int().min(1).max(1_000_000),
    lignes: z
      .array(
        z.object({
          articleId: id.nullable(),
          nom: libelle,
          quantite,
          /** En centièmes de devise. */
          prix: z.int().min(0).max(1_000_000_000_000),
        }),
      )
      .min(1)
      .max(200),
    frais: z.array(z.object({ libelle, montant })).max(40),
  }),
} as const;
type Enregistre = z.output<(typeof corpsRevient)["revient.enregistre"]>;

/** Tout reste entier jusqu'à la dernière division : aucun franc ne se perd en route. */
export function calculerRevient(r: Pick<Enregistre, "taux" | "coefficient" | "lignes" | "frais">) {
  const arrondir = (n: bigint, d: bigint) => Number((2n * n + d) / (2n * d));
  const enF = 100_000n;
  const taux = BigInt(r.taux);
  const valeurs = r.lignes.map((l) => BigInt(l.quantite) * BigInt(l.prix) * taux);
  const total = valeurs.reduce((s, v) => s + v, 0n);
  const achat = arrondir(total, enF);
  const frais = r.frais.reduce((s, f) => s + f.montant, 0);
  // Coefficient de revient : (total + frais) / total.
  const charge = total + BigInt(frais) * enF;
  return {
    achat,
    frais,
    revient: achat + frais,
    /** En points de base, pour l'afficher. */
    coefficientRevient: total > 0n ? arrondir(charge * 10_000n, total) : 0,
    lignes: r.lignes.map((l) => {
      const prix = BigInt(l.prix) * taux;
      const cout = total > 0n ? arrondir(prix * charge, enF * total) : 0;
      return { ...l, achat: arrondir(prix, enF), cout, vente: arrondir(BigInt(cout) * BigInt(r.coefficient), 10_000n) };
    }),
  };
}

export const extensionRevient: Extension = {
  tables: { revient: `id TEXT PRIMARY KEY, corps TEXT NOT NULL, le INTEGER NOT NULL` },
  async appliquer(base, op) {
    if (op.type === "revient.enregistre")
      await completer(base, "revient", op.corps.revientId, { corps: JSON.stringify(op.corps), le: op.faiteLe });
  },
  suite: (op) => (op.type === "revient.enregistre" ? { prefixe: "revient.", champs: [[["revientId"], op.corps.revientId]] } : null),
  controler: (op, _, passees) => (op.type === "revient.enregistre" && passees.length > 0 ? "Ce calcul est déjà enregistré" : null),
  numeroter: (op) => (op.type === "revient.enregistre" ? ["compteur_revient", "PR"] : null),
};

export interface Revient extends Enregistre {
  id: string;
  le: number;
}
export const lireRevients = async (base: Base): Promise<Revient[]> =>
  (await base.lire<{ id: string; corps: string; le: number }>(`SELECT * FROM revient ORDER BY le DESC, id DESC LIMIT 100`)).map(
    ({ corps, ...r }) => ({ ...(JSON.parse(corps) as Enregistre), ...r }),
  );
