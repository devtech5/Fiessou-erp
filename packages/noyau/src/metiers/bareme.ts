/**
 * Le calcul d'un bulletin de paie, repris de Maria Suite.
 *
 * Taux en points de base (630 = 6,30 %), montants en francs entiers.
 * Brut, moins cotisations, moins impôt, plus indemnités non imposables, moins
 * retenues : c'est le net.
 */

const rateOf = (montant: number, tauxBp: number) => Math.round((montant * tauxBp) / 10_000);

export interface TrancheImpot {
  /** Le taux s'applique à la part du revenu imposable AU-DESSUS de ce seuil. */
  seuil: number;
  tauxBp: number;
}

export interface BaremePaie {
  cnpsRetraiteSalarieBp: number;
  cnpsRetraitePatronalBp: number;
  /** Plafond mensuel de l'assiette retraite. */
  cnpsPlafondMensuel: number;
  prestationsFamilialesBp: number;
  accidentTravailBp: number;
  /** Barème progressif de l'impôt sur salaire, par tranches marginales. */
  tranchesImpot: TrancheImpot[];

  /** Plafond mensuel de l'assiette des prestations familiales et de l'accident du travail (75 000 F). */
  plafondPrestationsMensuel: number;
  /** Couverture maladie universelle : forfait mensuel retenu au salarié, et part de l'employeur. */
  cmuSalarie: number;
  cmuPatronal: number;
  /**
   * Vrai : l'impôt frappe le brut (réforme 2024). Faux : le brut moins la retraite.
   */
  impotSurBrut: boolean;
  /** RICF : réduction d'impôt par demi-part au-delà de la première part (5 500 F), 5 parts au plus. */
  reductionParDemiPart: number;
  /** Taxes de l'employeur sur le brut imposable, versées à la DGI avec l'ITS. */
  contributionEmployeurBp: number;
  taxeApprentissageBp: number;
  formationContinueBp: number;
}

/**
 * Barème ivoirien, celui de Maria Suite : impôt sur salaire de la réforme 2024
 * sur le brut, réduction pour charges de famille, CMU au forfait, prestations
 * familiales et accident du travail plafonnés. Les taux changent : quelqu'un de
 * l'entreprise les confirme avant le premier bulletin.
 */
export const BAREME_CI: BaremePaie = {
  cnpsRetraiteSalarieBp: 630,
  cnpsRetraitePatronalBp: 770,
  cnpsPlafondMensuel: 3_375_000,
  prestationsFamilialesBp: 575,
  accidentTravailBp: 200,
  tranchesImpot: [
    { seuil: 75_000, tauxBp: 1_600 },
    { seuil: 240_000, tauxBp: 2_100 },
    { seuil: 800_000, tauxBp: 2_400 },
    { seuil: 2_400_000, tauxBp: 2_800 },
    { seuil: 8_000_000, tauxBp: 3_200 },
  ],
  plafondPrestationsMensuel: 75_000,
  cmuSalarie: 500,
  cmuPatronal: 500,
  impotSurBrut: true,
  reductionParDemiPart: 5_500,
  contributionEmployeurBp: 120,
  taxeApprentissageBp: 40,
  formationContinueBp: 120,
};

/** Contrôle d'un barème saisi : rend le motif du refus, ou `null`. */
export function refusBareme(b: BaremePaie): string | null {
  const taux = [b.cnpsRetraiteSalarieBp, b.cnpsRetraitePatronalBp, b.prestationsFamilialesBp, b.accidentTravailBp];
  const taxes = [b.contributionEmployeurBp, b.taxeApprentissageBp, b.formationContinueBp];
  if ([...taux, ...taxes].some((t) => !Number.isInteger(t) || t < 0 || t > 5_000))
    return "Un taux de cotisation doit être compris entre 0 et 50 %.";
  if (!Number.isInteger(b.cnpsPlafondMensuel) || b.cnpsPlafondMensuel <= 0) return "Le plafond CNPS doit être un montant positif.";
  if (!Number.isInteger(b.plafondPrestationsMensuel) || b.plafondPrestationsMensuel <= 0) {
    return "Le plafond des prestations familiales doit être un montant positif.";
  }
  const forfaits = [b.cmuSalarie, b.cmuPatronal, b.reductionParDemiPart];
  if (forfaits.some((f) => !Number.isInteger(f) || f < 0)) return "La CMU et la réduction d'impôt sont des montants entiers positifs.";
  if (
    b.tranchesImpot.some(
      (t) => !Number.isInteger(t.seuil) || t.seuil < 0 || !Number.isInteger(t.tauxBp) || t.tauxBp < 0 || t.tauxBp > 6_000,
    )
  ) {
    return "Chaque tranche d'impôt porte un seuil positif et un taux entre 0 et 60 %.";
  }
  const seuils = b.tranchesImpot.map((t) => t.seuil);
  if (new Set(seuils).size !== seuils.length) return "Deux tranches d'impôt ont le même seuil.";
  return null;
}

/**
 * Impôt progressif par tranches marginales : chaque taux ne frappe que la part
 * du revenu comprise entre son seuil et le seuil suivant.
 */
export function impotProgressif(base: number, tranches: readonly TrancheImpot[]): number {
  if (base <= 0) return 0;
  const triees = [...tranches].sort((a, b) => a.seuil - b.seuil);
  let impot = 0;
  for (let i = 0; i < triees.length; i++) {
    const bas = triees[i]!.seuil;
    const haut = triees[i + 1]?.seuil ?? Infinity;
    if (base <= bas) break;
    impot += rateOf(Math.min(base, haut) - bas, triees[i]!.tauxBp);
  }
  return impot;
}

export interface ElementsVariables {
  salaireBase: number;
  /** Part du salaire de base non due : jours hors contrat, sans solde, absences. */
  retenueAbsence?: number;
  /** Primes et heures supplémentaires : soumises à cotisations et à l'impôt. */
  primesImposables: number;
  /** Indemnités de transport, de panier : ni cotisées ni imposées, dans les limites légales. */
  indemnitesNonImposables: number;
  /** Retenues sur le net : remboursement d'avance, de prêt, cantine. */
  retenuesDiverses: number;
  /**
   * Rappel de salaire : ce qu'un mois validé aurait dû payer et n'a pas payé
   * (augmentation rétroactive, prime oubliée). Négatif, il reprend un
   * trop-perçu. Cotisé et imposé avec le brut du mois où il est versé.
   */
  rappel?: number;
  /** Parts du quotient familial, en dixièmes : 10 = 1 part, 15 = 1,5. Absent : 1 part. */
  partsFiscales?: number;
}

export interface CalculBulletin {
  brut: number;
  assietteCnps: number;
  cnpsSalarie: number;
  baseImposable: number;
  /** Impôt du barème, avant la réduction pour charges de famille. */
  impotBrut: number;
  /** Réduction d'impôt pour charges de famille (RICF). */
  ricf: number;
  /** Impôt retenu : impôt brut moins RICF. */
  impot: number;
  cmuSalarie: number;
  net: number;
  cnpsPatronal: number;
  /** Assiette plafonnée des prestations familiales et de l'accident du travail. */
  assiettePrestations: number;
  prestationsFamiliales: number;
  accidentTravail: number;
  cmuPatronal: number;
  /** Cotisations sociales de l'employeur : retraite, prestations, accident, CMU. */
  chargesPatronales: number;
  contributionEmployeur: number;
  taxeApprentissage: number;
  formationContinue: number;
  /** Taxes de l'employeur versées à la DGI : contribution, apprentissage, formation continue. */
  taxesEmployeur: number;
  /** Ce que l'employeur débourse : brut, indemnités, charges et taxes patronales. */
  coutTotal: number;
}

/** Réduction pour charges de famille : par demi-part au-delà de la première, 5 parts au plus. */
export function reductionChargesFamille(partsFiscales: number, parDemiPart: number): number {
  const parts = Math.min(Math.max(partsFiscales, 10), 50);
  return Math.floor((parts - 10) / 5) * parDemiPart;
}

/**
 * Parts du quotient familial (en dixièmes) d'après le dossier : 1 part seul,
 * 2 parts marié, une demi-part par enfant à charge, une demi-part de plus au
 * parent seul qui élève un enfant ; 5 parts au plus. Règle usuelle de la DGI,
 * à contrôler pour un cas particulier (veuvage, enfant majeur étudiant…).
 */
export function partsFiscalesDe(situationFamiliale: string | null, enfantsACharge: number | null): number {
  const enfants = Math.max(0, enfantsACharge ?? 0);
  const marie = situationFamiliale === "marie";
  let parts = marie ? 20 : 10;
  if (enfants > 0) parts += (marie ? 0 : 5) + 5 * enfants;
  return Math.min(parts, 50);
}

/** « 1 part », « 2,5 parts ». */
export function libelleParts(partsFiscales: number): string {
  const n = partsFiscales / 10;
  return `${String(n).replace(".", ",")} part${n > 1 ? "s" : ""}`;
}

/**
 * Bulletin d'un salarié. L'assiette retraite est plafonnée, comme celle
 * des prestations familiales et de l'accident du travail quand le barème porte
 * leur plafond.
 */
export function calculerBulletinPaie(e: ElementsVariables, b: BaremePaie): CalculBulletin {
  const retenueAbsence = e.retenueAbsence ?? 0;
  for (const v of [e.salaireBase, retenueAbsence, e.primesImposables, e.indemnitesNonImposables, e.retenuesDiverses]) {
    if (!Number.isInteger(v) || v < 0) throw new Error("Les éléments de paie sont des montants entiers positifs.");
  }
  if (retenueAbsence > e.salaireBase) throw new Error("La retenue pour absence dépasse le salaire de base.");
  const rappel = e.rappel ?? 0;
  if (!Number.isInteger(rappel)) throw new Error("Le rappel est un montant entier.");
  const brut = e.salaireBase - retenueAbsence + e.primesImposables + rappel;
  if (brut < 0) throw new Error("Le trop-perçu à reprendre dépasse le salaire du mois : étalez-le sur plusieurs paies.");
  const partsFiscales = e.partsFiscales ?? 10;
  if (!Number.isInteger(partsFiscales) || partsFiscales < 10 || partsFiscales % 5 !== 0)
    throw new Error("Les parts fiscales vont de demi-part en demi-part, à partir d'une part.");
  const assietteCnps = Math.min(brut, b.cnpsPlafondMensuel);
  const cnpsSalarie = rateOf(assietteCnps, b.cnpsRetraiteSalarieBp);
  const baseImposable = b.impotSurBrut ? brut : brut - cnpsSalarie;
  const impotBrut = impotProgressif(baseImposable, b.tranchesImpot);
  const ricf = Math.min(impotBrut, reductionChargesFamille(partsFiscales, b.reductionParDemiPart));
  const impot = impotBrut - ricf;
  // La CMU est due pour un mois travaillé ; un bulletin à zéro n'en porte pas.
  const cmuSalarie = brut > 0 ? b.cmuSalarie : 0;
  const cmuPatronal = brut > 0 ? b.cmuPatronal : 0;
  const net = brut - cnpsSalarie - cmuSalarie - impot + e.indemnitesNonImposables - e.retenuesDiverses;
  if (net < 0) throw new Error("Les retenues dépassent ce qui revient au salarié : le net serait négatif.");
  const cnpsPatronal = rateOf(assietteCnps, b.cnpsRetraitePatronalBp);
  const assiettePrestations = Math.min(brut, b.plafondPrestationsMensuel);
  const prestationsFamiliales = rateOf(assiettePrestations, b.prestationsFamilialesBp);
  const accidentTravail = rateOf(assiettePrestations, b.accidentTravailBp);
  const chargesPatronales = cnpsPatronal + prestationsFamiliales + accidentTravail + cmuPatronal;
  const contributionEmployeur = rateOf(brut, b.contributionEmployeurBp);
  const taxeApprentissage = rateOf(brut, b.taxeApprentissageBp);
  const formationContinue = rateOf(brut, b.formationContinueBp);
  const taxesEmployeur = contributionEmployeur + taxeApprentissage + formationContinue;
  return {
    brut,
    assietteCnps,
    cnpsSalarie,
    baseImposable,
    impotBrut,
    ricf,
    impot,
    cmuSalarie,
    net,
    cnpsPatronal,
    assiettePrestations,
    prestationsFamiliales,
    accidentTravail,
    cmuPatronal,
    chargesPatronales,
    contributionEmployeur,
    taxeApprentissage,
    formationContinue,
    taxesEmployeur,
    coutTotal: brut + e.indemnitesNonImposables + chargesPatronales + taxesEmployeur,
  };
}

/**
 * Part du salaire de base retenue pour `joursNonPayes` sur `joursMois`. Tout
 * le mois non payé retient tout le salaire, au franc près.
 */
export function retenueAbsence(salaireBase: number, joursNonPayes: number, joursMois: number): number {
  if (joursMois <= 0 || joursNonPayes <= 0) return 0;
  if (joursNonPayes >= joursMois) return salaireBase;
  return Math.round((salaireBase * joursNonPayes) / joursMois);
}
