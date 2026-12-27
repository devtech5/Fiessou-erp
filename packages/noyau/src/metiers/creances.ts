import { jourDe, joursEntreDates } from "../calendrier.ts";
import type { Ecriture } from "../depot.ts";
import type { Piece } from "./factures.ts";

/**
 * Qui doit quoi, et depuis combien de temps : la balance âgée de Holy Suite.
 * Un paiement solde d'abord la facture qu'il vise, sinon la dette la plus ancienne.
 */

export const TRANCHES = {
  non_echu: "Non échu",
  j30: "1 à 30 jours",
  j60: "31 à 60 jours",
  j90: "61 à 90 jours",
  plus: "Plus de 90 jours",
} as const;
export type Tranche = keyof typeof TRANCHES;

export interface Dette {
  /** L'identifiant de la facture, ou de l'écriture pour une vente au comptoir. */
  id: string;
  libelle: string;
  /** Sans échéance, la dette est due le jour même. */
  echeance: string;
  reste: number;
}

export function trancheDe(echeance: string, aujourdhui: string): Tranche {
  const retard = joursEntreDates(echeance, aujourdhui);
  if (retard <= 0) return "non_echu";
  return retard <= 30 ? "j30" : retard <= 60 ? "j60" : retard <= 90 ? "j90" : "plus";
}

/** Rapproche les dettes d'un client de ses paiements. `du` : le solde du client, qui fait foi. */
export function dettesDe(
  ecritures: readonly Ecriture[],
  pieces: readonly Piece[],
  du: number,
): Dette[] {
  const factures = pieces.filter((p) => p.genre === "facture" && p.statut === "due");
  const dettes: Dette[] = factures.map((p) => ({
    id: p.id,
    libelle: [`Facture ${p.numero ?? ""}`.trim(), p.objet].filter(Boolean).join(", "),
    echeance: p.echeance ?? jourDe(p.le),
    reste: p.reste,
  }));
  // Le reste du solde vient des ventes au comptoir et des soldes repris, les plus récents restant dus.
  let comptoir = du - dettes.reduce((s, d) => s + d.reste, 0);
  const ventes = ecritures
    .filter((e) => e.genre === "credit" && e.montant > 0 && !/^Facture /.test(e.libelle))
    .sort((a, b) => b.le - a.le);
  for (const v of ventes) {
    if (comptoir <= 0) break;
    const reste = Math.min(comptoir, v.montant);
    dettes.push({ id: v.id, libelle: v.libelle, echeance: jourDe(v.le), reste });
    comptoir -= reste;
  }
  // Un paiement libre a pu solder une facture encore ouverte : la plus ancienne d'abord.
  dettes.sort((a, b) => a.echeance.localeCompare(b.echeance));
  for (let trop = -comptoir, i = 0; trop > 0 && i < dettes.length; i++) {
    const n = Math.min(trop, dettes[i]!.reste);
    dettes[i]!.reste -= n;
    trop -= n;
  }
  return dettes.filter((d) => d.reste > 0);
}

export function balanceAgee(dettes: readonly Dette[], aujourdhui: string): Record<Tranche, number> {
  const b: Record<Tranche, number> = { non_echu: 0, j30: 0, j60: 0, j90: 0, plus: 0 };
  for (const d of dettes) b[trancheDe(d.echeance, aujourdhui)] += d.reste;
  return b;
}
