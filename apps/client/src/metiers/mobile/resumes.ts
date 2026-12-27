import { formaterF, RESEAUX, type EtatMobile } from "@fiessou/noyau";

/** Ce que les réseaux tiennent ensemble, hors espèces et banque. */
export const totalUv = ({ soldes, reglages }: EtatMobile) =>
  (soldes ?? []).filter((s) => RESEAUX.some((r) => r === s.moyen && reglages.reseaux[r].actif)).reduce((t, s) => t + s.montant, 0);

/** Les chiffres montrés sur l'accueil, sous le nom de chaque module. */
export function resumesMobile(m: EtatMobile): Record<string, string> {
  const attente = m.transactions.filter((t) => t.statut === "attente").length;
  const faites = m.transactions.filter((t) => t.statut === "faite").length;
  return {
    mobile:
      attente > 0
        ? `${attente} en attente d’accord`
        : faites > 0
          ? `${faites} transaction${faites > 1 ? "s" : ""} aujourd’hui`
          : "Dépôts, retraits et paiements",
    reseaux: m.ouvert ? `${formaterF(totalUv(m))} en UV` : "Donnez vos soldes d’ouverture",
    point: "Volumes et commissions",
  };
}
