import { RESEAUX, type EtatMobile } from "@fiessou/noyau";

/** Ce que les réseaux tiennent ensemble, hors espèces et banque. */
export const totalUv = ({ soldes, reglages }: EtatMobile) =>
  (soldes ?? []).filter((s) => RESEAUX.some((r) => r === s.moyen && reglages.reseaux[r].actif)).reduce((t, s) => t + s.montant, 0);

const compter = (m: EtatMobile, statut: string) => m.transactions.filter((t) => t.statut === statut).length;
export const enAttenteDAccord = (m: EtatMobile) => compter(m, "attente");
export const transactionsFaites = (m: EtatMobile) => compter(m, "faite");
