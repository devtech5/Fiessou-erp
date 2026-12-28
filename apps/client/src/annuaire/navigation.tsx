import { useSyncExternalStore, type AnchorHTMLAttributes } from "react";

import { ecrireFiltre, type Filtre } from "@fiessou/noyau";

/** Les adresses de l'annuaire. */
export const ACCUEIL = "/annuaire";
export const DEMANDES = "/annuaire/demandes";
export const versRecherche = (f: Partial<Filtre>) => `/annuaire/recherche${ecrireFiltre(f)}`;
export const versFiche = (id: string) => `/annuaire/${id}`;

const CHANGE = "fiessou-annuaire";
/** `remplacer` : un filtre qui change ne remplit pas l'historique du bouton Précédent. */
export function aller(adresse: string, { remplacer = false } = {}) {
  history[remplacer ? "replaceState" : "pushState"](null, "", adresse);
  dispatchEvent(new Event(CHANGE));
  if (!remplacer) scrollTo(0, 0);
}
function abonner(prevenir: () => void) {
  addEventListener("popstate", prevenir);
  addEventListener(CHANGE, prevenir);
  return () => {
    removeEventListener("popstate", prevenir);
    removeEventListener(CHANGE, prevenir);
  };
}
/** Le chemin et la recherche, relus à chaque changement de page. */
export const useAdresse = () => useSyncExternalStore(abonner, () => location.pathname + location.search);

/** Un vrai lien : il s'ouvre aussi dans un nouvel onglet et se copie. */
export const Lien = ({ href, onClick, ...reste }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
  <a
    href={href}
    onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      aller(href);
    }}
    {...reste}
  />
);
