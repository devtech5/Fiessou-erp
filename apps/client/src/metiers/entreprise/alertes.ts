import { alerteDe, modulesPour, niveauPeremption, registreDe, statutDe, type Etat } from "@fiessou/noyau";

import { enAttenteDAccord } from "../mobile/resumes.ts";
import { bonsAPreparer, reservationsDuJour } from "../restaurant/resumes.ts";
import { aujourdhui, peutDecider, peutPayer, pluriel } from "./commun.tsx";

export const nonLus = (etat: Etat) => etat.conversations.reduce((s, c) => s + c.nonLus.length, 0);

/** Pour chaque module, combien de choses pressent et lesquelles, en quelques mots. Absent quand rien ne presse. */
function presse(etat: Etat): Record<string, [nombre: number, texte: string]> {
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
      ? {
          demandes: [
            aDecider + aPayer,
            [aDecider > 0 && `${aDecider} à approuver`, aPayer > 0 && `${aPayer} à décaisser`].filter(Boolean).join(", "),
          ] as [number, string],
        }
      : {}),
    ...Object.fromEntries(
      [...echeances].map(([module, n]): [string, [number, string]] => [module, [n, `${pluriel(n, "échéance")} à surveiller`]]),
    ),
    ...(perimes > 0
      ? { lots: [perimes, `${perimes} ${perimes > 1 ? "lots périmés" : "lot périmé"}`] as [number, string] }
      : bientot > 0
        ? { lots: [bientot, `${bientot} à écouler vite`] as [number, string] }
        : {}),
    ...(e.devisEnAttente
      ? { annuaire: [e.devisEnAttente, `${pluriel(e.devisEnAttente, "demande")} de devis`] as [number, string] }
      : {}),
    ...(nonLus(etat) > 0 ? { messagerie: [nonLus(etat), `${nonLus(etat)} à lire`] as [number, string] } : {}),
  };
}

export const alertes = (etat: Etat): Record<string, string> =>
  Object.fromEntries(Object.entries(presse(etat)).map(([cle, [, texte]]) => [cle, texte]));

/** Les modules où quelque chose presse, parmi ceux que cette personne ouvre. */
export function aSuivre(etat: Etat): string[] {
  const textes = alertes(etat);
  return modulesPour(etat.entreprise!).flatMap((m) => (textes[m.cle] ? [m.cle] : []));
}

/** Le nombre porté par la tuile d'un module : ce qui presse, et le travail du moment en cuisine et au guichet. */
export function attentes(etat: Etat): Record<string, number> {
  const { restaurant, mobile } = etat;
  return {
    ...(restaurant && { cuisine: bonsAPreparer(restaurant), reservations: reservationsDuJour(restaurant) }),
    ...(mobile && { mobile: enAttenteDAccord(mobile) }),
    ...Object.fromEntries(Object.entries(presse(etat)).map(([cle, [nombre]]) => [cle, nombre])),
  };
}
