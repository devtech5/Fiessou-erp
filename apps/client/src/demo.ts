/** Vrai dans la version construite pour l'adresse de démonstration. */
export const DEMONSTRATION = import.meta.env.VITE_DEMO === "1";

/** Le visiteur essaie l'inscription et l'achat, avec le parcours réel. Fixé au chargement : y entrer ou en sortir recharge la page. */
const CLE = "fiessou-essai";
export const ESSAI = DEMONSTRATION && localStorage.getItem(CLE) !== null;
/** Le visiteur joue un personnage : aucune protection de compte à montrer. */
export const DEMO = DEMONSTRATION && !ESSAI;

export function ouvrirEssai() {
  localStorage.setItem(CLE, "oui");
  // Entré par « Se connecter », le visiteur demande ici l'inscription.
  history.replaceState(null, "", "/inscription");
  location.reload();
}
export function fermerEssai() {
  for (const cle of Object.keys(localStorage)) if (cle.startsWith("fiessou")) localStorage.removeItem(cle);
  sessionStorage.clear();
  // Retour au choix du personnage, pas à la page publique.
  history.replaceState(null, "", "/connexion");
  location.reload();
}
