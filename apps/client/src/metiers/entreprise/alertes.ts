import { alerteDe, niveauPeremption, registreDe, statutDe, type Etat } from "@fiessou/noyau";

import { aujourdhui, peutDecider, peutPayer, pluriel } from "./commun.tsx";

export const nonLus = (etat: Etat) => etat.conversations.reduce((s, c) => s + c.nonLus.length, 0);

/** Pour chaque module, ce qui presse, en quelques mots. Absent quand rien ne presse. */
export function alertes(etat: Etat): Record<string, string> {
  const jour = aujourdhui();
  const echeances = new Map<string, number>();
  for (const f of etat.fiches)
    if (!statutDe(f)?.clos && alerteDe(f, jour) !== null) {
      const { module } = registreDe(f.registre)!;
      echeances.set(module, (echeances.get(module) ?? 0) + 1);
    }
  const niveaux = etat.lots.filter((l) => l.reste > 0).map((l) => niveauPeremption(l.peremption, jour));
  const perimes = niveaux.filter((n) => n === "perime").length;
  const bientot = niveaux.filter((n) => n === "critique").length;
  const e = etat.entreprise!;
  const aDecider = etat.bureau?.demandes.filter((d) => peutDecider(e, d)).length ?? 0;
  const aPayer = etat.bureau?.demandes.filter((d) => peutPayer(e, d)).length ?? 0;
  return {
    ...(aDecider + aPayer > 0
      ? { demandes: [aDecider > 0 && `${aDecider} à approuver`, aPayer > 0 && `${aPayer} à décaisser`].filter(Boolean).join(", ") }
      : {}),
    ...Object.fromEntries([...echeances].map(([module, n]) => [module, `${pluriel(n, "échéance")} à surveiller`])),
    ...(perimes > 0 ? { lots: `${perimes} ${perimes > 1 ? "lots périmés" : "lot périmé"}` } : bientot > 0 ? { lots: `${bientot} à écouler vite` } : {}),
    ...(nonLus(etat) > 0 ? { messagerie: `${nonLus(etat)} à lire` } : {}),
  };
}
