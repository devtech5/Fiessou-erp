import { jourDe, moisDe } from "../calendrier.ts";
import { totaliserPiece, type Piece } from "./factures.ts";
import type { Fiche } from "./registres.ts";

/**
 * La commission d'un commercial sur un mois, reprise de Holy Suite : sur ce que
 * ses clients ont payé, ou sur ce qu'il a facturé, toujours hors taxes.
 */
export interface CalculCommission {
  ca: number;
  /** En points de base. */
  taux: number;
  commission: number;
  /** Null sans objectif. */
  atteint: boolean | null;
  factures: { id: string; numero: string | null; client: string; montant: number }[];
}

/** Un montant payé TTC, ramené à sa part hors taxes. */
const partHt = (p: Piece, montant: number) => Math.round((montant * totaliserPiece(p.lignes, p.remise, p.tva).ht) / p.total);

export function calculerCommission(
  commercial: Fiche,
  pieces: readonly Piece[],
  mois: string,
): CalculCommission {
  const v = commercial.valeurs;
  const surFacture = v.base === "facture";
  const factures = pieces.flatMap((p) => {
    if (p.genre !== "facture" || p.statut === "annulee" || p.commercial?.id !== commercial.id) return [];
    const montant = surFacture
      ? moisDe(jourDe(p.le)) === mois
        ? partHt(p, p.total)
        : 0
      : p.reglements.filter((r) => moisDe(jourDe(r.le)) === mois).reduce((s, r) => s + partHt(p, r.montant), 0);
    return montant > 0 ? [{ id: p.id, numero: p.numero, client: p.client.nom, montant }] : [];
  });
  const ca = factures.reduce((s, f) => s + f.montant, 0);
  const objectif = Number(v.objectif ?? 0);
  const atteint = objectif > 0 ? ca >= objectif : null;
  const taux = Number((atteint && v.taux_objectif) || v.taux || 0);
  return { ca, taux, commission: Math.round((ca * taux) / 10_000), atteint, factures };
}
