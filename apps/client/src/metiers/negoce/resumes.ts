import type { Etat } from "@fiessou/noyau";

export const resumesNegoce = (etat: Etat): Record<string, string> => ({
  ...(etat.lots.length > 0 ? { lots: `${etat.lots.filter((l) => l.reste > 0).length} en stock` } : {}),
  cloture: etat.caisse.ouverte ? "Caisse ouverte" : "Caisse fermée",
});
