/**
 * Les adresses ouvertes à tous, sans compte : l'arrivée, la partie Pro et l'annuaire.
 * Le reste est l'application, qui se repère au signe « # ».
 */
export type Partie = "arrivee" | "pro" | "annuaire";

export const INSCRIPTION = "/inscription";
export const CONNEXION = "/connexion";

export function partieDe(chemin: string): Partie | null {
  if (chemin === "/") return "arrivee";
  if (/^\/pro\/?$/.test(chemin)) return "pro";
  return /^\/annuaire(\/|$)/.test(chemin) ? "annuaire" : null;
}

/** L'application garde ceci sur un appareil où quelqu'un est entré, a été invité ou essaie l'inscription. */
const TRACES = ["fiessou-compte", "fiessou-enseigne", "fiessou-connexion", "fiessou-invitation", "fiessou-essai"];

/** Sur un appareil qui connaît Fiessou, « / » ouvre l'application : personne ne repasse par l'arrivée pour vendre. */
export function partieAMontrer(chemin: string, ancre: string, connu: boolean): Partie | null {
  const partie = partieDe(chemin);
  return partie === "arrivee" && (connu || ancre.length > 1) ? null : partie;
}

function appareilConnu() {
  try {
    if (TRACES.some((cle) => localStorage.getItem(cle) !== null)) return true;
  } catch {
    // Stockage refusé par le navigateur : c'est un visiteur.
  }
  return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}
export const partieOuverte = () => partieAMontrer(location.pathname, location.hash, appareilConnu());

/** Change de page sans recharger. L'application, elle, s'ouvre par un vrai chargement. */
export function aller(adresse: string) {
  const vers = new URL(adresse, location.href);
  if (!partieAMontrer(vers.pathname, vers.hash, appareilConnu())) return location.assign(vers);
  history.pushState(null, "", vers);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo({ top: 0, behavior: "instant" });
}
