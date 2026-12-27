import { niveauPeremption, type Etat } from "@fiessou/noyau";

import { aujourdhui } from "../entreprise/commun.tsx";

function resumeLots({ lots }: Etat): string {
  const restants = lots.filter((l) => l.reste > 0);
  const niveaux = restants.map((l) => niveauPeremption(l.peremption, aujourdhui()));
  const perimes = niveaux.filter((n) => n === "perime").length;
  const bientot = niveaux.filter((n) => n === "critique").length;
  if (perimes > 0) return `${perimes} ${perimes > 1 ? "lots périmés" : "lot périmé"}`;
  return bientot > 0 ? `${bientot} à écouler vite` : `${restants.length} en stock`;
}

export const resumesNegoce = (etat: Etat): Record<string, string> => ({
  ...(etat.lots.length > 0 ? { lots: resumeLots(etat) } : {}),
  cloture: etat.caisse.ouverte ? "Caisse ouverte" : "Caisse fermée",
});
