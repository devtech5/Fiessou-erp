/**
 * Parts de stock.
 *
 * Chaque appareil ne vend que la part que le serveur lui a confiée. La somme
 * des parts ne dépasse jamais le stock : même coupées l'une de l'autre, deux
 * caisses ne vendent pas deux fois le même article.
 *
 * La part d'un appareil hors ligne reste bloquée jusqu'à son retour, ou
 * jusqu'à ce que le responsable retire l'appareil.
 *
 * Plus tard, une caisse principale pourra redistribuer SA part aux caisses du
 * même Wi-Fi avec cette même règle.
 */
export function partPour(stock: number, partsDesAutres: readonly number[]): number {
  const libre = Math.max(0, stock - partsDesAutres.reduce((s, p) => s + p, 0));
  const autresSansPart = partsDesAutres.filter((p) => p === 0).length;
  return Math.ceil(libre / (1 + autresSansPart));
}
