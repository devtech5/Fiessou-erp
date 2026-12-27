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

const sansAccent = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Par nom, référence, code-barres, marque ou catégorie. */
export function chercherArticles(articles: Article[], texte: string): Article[] {
  const mots = sansAccent(texte.trim()).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return articles;
  return articles.filter((a) => {
    const tout = sansAccent([a.nom, a.variante, a.detail && Object.values(a.detail).join(" ")].join(" "));
    return mots.every((m) => tout.includes(m));
  });
}
/** À racheter : le stock est au seuil fixé, ou en dessous. */
export const sousSeuil = (a: Article) => a.suivi && a.detail?.seuil != null && a.stock <= a.detail.seuil;
