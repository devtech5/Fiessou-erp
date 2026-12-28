import { useSyncExternalStore } from "react";

import { ecrireFiltre, type Filtre } from "@fiessou/noyau";

/** Les adresses de l'annuaire. On change de page avec « Lien » et « aller » du dossier public. */
export const ACCUEIL = "/annuaire";
export const DEMANDES = "/annuaire/demandes";
export const versRecherche = (f: Partial<Filtre>) => `/annuaire/recherche${ecrireFiltre(f)}`;
export const versFiche = (id: string) => `/annuaire/${id}`;

/** Un filtre qui change remplace l'adresse : le bouton Précédent revient à la page d'avant, pas au filtre d'avant. */
export function remplacer(adresse: string) {
  history.replaceState(null, "", adresse);
  dispatchEvent(new PopStateEvent("popstate"));
}
function abonner(prevenir: () => void) {
  addEventListener("popstate", prevenir);
  return () => removeEventListener("popstate", prevenir);
}
/** Le chemin et la recherche, relus à chaque changement de page. */
export const useAdresse = () => useSyncExternalStore(abonner, () => location.pathname + location.search);
