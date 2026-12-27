import {
  DETAIL_VIDE,
  formaterF,
  jourLong,
  nomComplet,
  type Article,
  type Etat,
} from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { entier, Erreur, grouper, useAction } from "../../outils.tsx";
import type { Rayon } from "../../rayon.ts";
import { aujourdhui, Champ, Feuille } from "../entreprise/commun.tsx";

/** Tout ce qu'une petite boutique peut ignorer : la section reste repliée tant qu'on ne l'ouvre pas. */
export function FicheDetaillee({ rayon }: { rayon: Rayon }) {
  const { enCours, erreur, lancer } = useAction();
  const { articles } = rayon;
  const d = articles[0]!.detail ?? DETAIL_VIDE;
  const cout = articles[0]!.cout;
  return (
    <details open={articles.some((a) => a.detail || a.cout !== null)}>
      <summary>Référence, code-barres et coût</summary>
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const texte = (nom: string) => String(f.get(nom) ?? "");
          void lancer(async () => {
            const seuil = texte("seuil").trim();
            await noterTout([
              ...articles.map((a) => ({
                type: "article.detaille" as const,
                corps: {
                  articleId: a.id,
                  reference: texte("reference"),
                  codeBarres: texte(`code-${a.id}`),
                  categorie: texte("categorie"),
                  marque: texte("marque"),
                  unite: texte("unite"),
                  seuil: seuil === "" ? null : entier(seuil),
                  caracteristiques: texte("caracteristiques"),
                },
              })),
              ...(texte("cout").trim() === "" || entier(texte("cout")) === cout
                ? []
                : articles.map((a) => ({ type: "article.cout" as const, corps: { articleId: a.id, cout: entier(texte("cout")) } }))),
            ]);
          });
        }}
      >
        <div className="deux">
          <Champ titre="Référence" name="reference" maxLength={60} defaultValue={d.reference} />
          <Champ titre="Marque" name="marque" maxLength={60} defaultValue={d.marque} />
        </div>
        <div className="deux">
          <Champ titre="Catégorie" name="categorie" maxLength={60} defaultValue={d.categorie} />
          <Champ titre="Unité" name="unite" maxLength={60} placeholder="Boîte de 100" defaultValue={d.unite} />
        </div>
        {articles.map((a) => (
          <Champ
            key={a.id}
            titre={a.variante ? `Code-barres, ${a.variante}` : "Code-barres"}
            name={`code-${a.id}`}
            maxLength={60}
            defaultValue={a.detail?.codeBarres}
            // Une douchette valide après chaque code : on reste dans la fiche.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          />
        ))}
        <div className="deux">
          <Champ titre="Coût de revient en F" name="cout" inputMode="numeric" defaultValue={cout ?? ""} />
          <Champ titre="Prévenir en dessous de" name="seuil" inputMode="numeric" defaultValue={d.seuil ?? ""} />
        </div>
        {cout !== null && rayon.prix > 0 && (
          <p className="doux">
            Marge : {formaterF(rayon.prix - cout)} par unité, soit {Math.round((100 * (rayon.prix - cout)) / rayon.prix)} % du prix de vente. Un
            vendeur ne voit pas le coût.
          </p>
        )}
        <label className="champ">
          Caractéristiques techniques
          <textarea name="caracteristiques" rows={4} maxLength={2000} defaultValue={d.caracteristiques} />
        </label>
        <Erreur texte={erreur} />
        <button className="bouton creux" disabled={enCours}>
          Enregistrer la fiche
        </button>
      </form>
    </details>
  );
}

/** La liste des prix à remettre aux clients, rangée par catégorie. */
export function Bareme({ etat }: { etat: Etat }) {
  const rangs = grouper(
    [...etat.articles].sort((a, b) => (a.detail?.categorie ?? "").localeCompare(b.detail?.categorie ?? "") || a.nom.localeCompare(b.nom)),
    (a: Article) => a.detail?.categorie || "Autres articles",
  );
  return (
    <>
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer le barème des prix
      </button>
      <Feuille entreprise={etat.entreprise!} titre="Barème des prix">
        <p>Prix en vigueur au {jourLong(aujourdhui())}.</p>
        {rangs.map(([categorie, articles]) => (
          <table key={categorie}>
            <thead>
              <tr>
                <th>{categorie}</th>
                <th>Référence</th>
                <th>Unité</th>
                <th>Prix de vente</th>
              </tr>
            </thead>
            <tbody>
              {articles.map((a) => (
                <tr key={a.id}>
                  <td>{[nomComplet(a), a.detail?.marque].filter(Boolean).join(", ")}</td>
                  <td>{a.detail?.reference}</td>
                  <td>{a.detail?.unite}</td>
                  <td>{formaterF(a.prix)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </Feuille>
    </>
  );
}
