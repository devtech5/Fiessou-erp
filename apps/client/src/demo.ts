/** Vrai dans la version construite pour l'adresse de démonstration. */
const DEMONSTRATION = import.meta.env.VITE_DEMO === "1";

/** Le visiteur essaie l'inscription et l'achat, avec le parcours réel. Fixé au chargement : y entrer ou en sortir recharge la page. */
const CLE = "fiessou-essai";
export const ESSAI = DEMONSTRATION && localStorage.getItem(CLE) !== null;
/** Le visiteur joue un personnage : aucune protection de compte à montrer. */
export const DEMO = DEMONSTRATION && !ESSAI;

export function ouvrirEssai() {
  localStorage.setItem(CLE, "oui");
  location.reload();
}
export function fermerEssai() {
  for (const cle of Object.keys(localStorage)) if (cle.startsWith("fiessou")) localStorage.removeItem(cle);
  sessionStorage.clear();
  location.hash = "";
  location.reload();
}
