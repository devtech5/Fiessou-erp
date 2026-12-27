import { formaterF, type EtatRestaurant } from "@fiessou/noyau";

/** Les chiffres montrés sur l'accueil, sous le nom de chaque module. */
export function resumesRestaurant({ lignes, plats }: EtatRestaurant): Record<string, string> {
  const dues = lignes.filter((l) => !l.soldee);
  const bons = new Set(lignes.filter((l) => l.etat === "prepare").map((l) => l.bonId)).size;
  const epuises = plats.filter((p) => p.epuise).length;
  return {
    salle: dues.length > 0 ? `${formaterF(dues.reduce((s, l) => s + l.prix * l.quantite, 0))} à encaisser` : "",
    cuisine: bons === 0 ? "Rien à préparer" : `${bons} bon${bons > 1 ? "s" : ""} à préparer`,
    carte:
      plats.length === 0
        ? "Plats, photos et prix"
        : epuises > 0
          ? `${epuises} épuisé${epuises > 1 ? "s" : ""} aujourd’hui`
          : `${plats.length} plats`,
  };
}
