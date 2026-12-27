/** Un montant est un entier de francs CFA : jamais de virgule, jamais de flottant. */
export const formaterF = (montant: number) =>
  `${montant.toLocaleString("fr-FR").replace(/\s/g, "\u00a0")}\u00a0F`;

/** Billets utiles pour payer `total`, du plus petit au plus grand. */
export function billetsPour(total: number): number[] {
  const billets = [500, 1000, 2000, 5000, 10000].filter((b) => b >= total);
  return billets.length > 0 ? billets : [Math.ceil(total / 10000) * 10000];
}
