/**
 * Quitter l'annuaire pour se connecter, puis revenir à la même page. La
 * connexion a ses propres écrans : ils n'ont pas à connaître l'annuaire.
 */
const CLE = "fiessou-retour";
/** Une connexion abandonnée ne doit pas ramener ici une heure plus tard. */
const DUREE = 30 * 60_000;

/** Seulement une adresse de l'annuaire : jamais un autre site. */
export const estRetour = (adresse: unknown): adresse is string => typeof adresse === "string" && /^\/annuaire(?:[/?][^\\]*)?$/.test(adresse);

export function garderRetour(adresse = location.pathname + location.search, maintenant = Date.now()) {
  sessionStorage.setItem(CLE, JSON.stringify({ adresse, avant: maintenant + DUREE }));
}
export const oublierRetour = () => sessionStorage.removeItem(CLE);

/** L'adresse où revenir, une seule fois. */
export function prendreRetour(maintenant = Date.now()): string | null {
  const garde = sessionStorage.getItem(CLE);
  if (!garde) return null;
  oublierRetour();
  try {
    const { adresse, avant } = JSON.parse(garde) as { adresse?: unknown; avant?: unknown };
    return estRetour(adresse) && typeof avant === "number" && maintenant < avant ? adresse : null;
  } catch {
    return null;
  }
}
