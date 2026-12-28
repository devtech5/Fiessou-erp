import { nomComplet, type Article } from "@fiessou/noyau";

/** Choisir un article du stock, avec sa référence pour ne pas se tromper. */
export const ChoixArticle = ({
  articles,
  valeur,
  choisir,
  titre = "Article",
}: {
  articles: readonly Article[];
  valeur: string;
  choisir: (id: string) => void;
  titre?: string;
}) => (
  <label className="champ">
    {titre}
    <select value={valeur} required onChange={(e) => choisir(e.target.value)}>
      <option value="">Choisir un article</option>
      {articles.map((a) => (
        <option key={a.id} value={a.id}>
          {[nomComplet(a), a.detail?.reference].filter(Boolean).join(", ")}
        </option>
      ))}
    </select>
  </label>
);
