import { comparerVariantes, type Article } from "@fiessou/noyau";

/** Ce qu'on voit en rayon : un article simple, ou un modèle avec ses pointures. */
export interface Rayon {
  cle: string;
  nom: string;
  prix: number;
  modeleId: string | null;
  articles: Article[];
}

export function enRayons(articles: Article[]): Rayon[] {
  const rayons = new Map<string, Rayon>();
  for (const a of articles) {
    const cle = a.modeleId ?? a.id;
    const rayon = rayons.get(cle) ?? { cle, nom: a.nom, prix: a.prix, modeleId: a.modeleId, articles: [] };
    rayon.articles.push(a);
    rayons.set(cle, rayon);
  }
  for (const r of rayons.values()) r.articles.sort((a, b) => comparerVariantes(a.variante ?? "", b.variante ?? ""));
  return [...rayons.values()];
}
