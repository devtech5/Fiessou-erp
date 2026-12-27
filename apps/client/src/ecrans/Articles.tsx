import { useState, type FormEvent } from "react";

import { formaterF, nouvelId, type Article } from "@fiessou/noyau";

import { noter } from "../magasin.ts";
import { entier, Erreur, useAction, type PropsEcran } from "../outils.tsx";

export function Articles({ etat }: PropsEcran) {
  const [choix, definirChoix] = useState<string | "nouveau" | null>(null);
  const article = etat.articles.find((a) => a.id === choix);
  const fermer = () => definirChoix(null);
  if (choix === "nouveau") return <Fiche fermer={fermer} />;
  if (article) return <Fiche article={article} fermer={fermer} />;
  return (
    <>
      <h1>Mes articles</h1>
      <button className="bouton large" onClick={() => definirChoix("nouveau")}>
        Ajouter un article
      </button>
      {etat.articles.length === 0 ? (
        <p className="doux">Vous pouvez aussi vendre sans article, en tapant juste le montant.</p>
      ) : (
        <ul className="liste">
          {etat.articles.map((a) => (
            <li key={a.id}>
              <div className="pousse">
                {a.nom}
                <p className="doux">
                  {formaterF(a.prix)}
                  {a.suivi ? `, ${a.stock} en stock` : ", pas encore compté"}
                </p>
              </div>
              <button className="bouton creux" aria-label={`Ouvrir ${a.nom}`} onClick={() => definirChoix(a.id)}>
                Ouvrir
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Fiche({ article, fermer }: { article?: Article; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();

  const enregistrer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void lancer(async () => {
      const articleId = article?.id ?? nouvelId();
      await noter("article.enregistre", { articleId, nom: String(f.get("nom")), prix: entier(f.get("prix")), retire: false });
      const stock = String(f.get("stock") ?? "");
      if (!article && stock !== "") await noter("stock.mouvement", { articleId, ecart: entier(stock), motif: "comptage" });
      fermer();
    });
  };
  const bouger = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const n = entier(new FormData(e.currentTarget).get("quantite"));
    const compter = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "comptage";
    void lancer(async () => {
      await noter("stock.mouvement", {
        articleId: article!.id,
        ecart: compter ? n - article!.stock : n,
        motif: compter ? "comptage" : "entree",
      });
      fermer();
    });
  };

  return (
    <>
      <form className="pile" onSubmit={enregistrer}>
        <h1>{article ? article.nom : "Nouvel article"}</h1>
        <label className="champ">
          Nom
          <input name="nom" required pattern=".*\S.*" maxLength={160} defaultValue={article?.nom} autoComplete="off" />
        </label>
        <label className="champ">
          Prix de vente en F
          <input name="prix" required inputMode="numeric" defaultValue={article?.prix} autoComplete="off" />
        </label>
        {!article && (
          <label className="champ">
            Combien en avez-vous ? (facultatif)
            <input name="stock" inputMode="numeric" autoComplete="off" />
          </label>
        )}
        <Erreur texte={erreur} />
        <button className="bouton large" disabled={enCours}>
          Enregistrer
        </button>
      </form>
      {article && (
        <form className="pile" onSubmit={bouger}>
          <div className="serre">
            <h2>{article.suivi ? `${article.stock} en stock` : "Stock pas encore compté"}</h2>
            {article.suivi && article.stock > article.disponible && (
              <p className="doux">
                Cette caisse peut en vendre {article.disponible}. Le reste est gardé pour vos autres appareils.
              </p>
            )}
          </div>
          <label className="champ">
            Quantité
            <input name="quantite" required inputMode="numeric" autoComplete="off" />
          </label>
          <div className="rang">
            {article.suivi && (
              <button className="bouton creux pousse" value="entree" disabled={enCours}>
                J’en ai reçu
              </button>
            )}
            <button className="bouton creux pousse" value="comptage" disabled={enCours}>
              J’ai tout compté
            </button>
          </div>
        </form>
      )}
      <div className="rang">
        <button className="lien" onClick={fermer}>
          Retour
        </button>
        {article && (
          <button
            className="lien"
            disabled={enCours}
            onClick={() =>
              void lancer(async () => {
                await noter("article.enregistre", { articleId: article.id, nom: article.nom, prix: article.prix, retire: true });
                fermer();
              })
            }
          >
            Ne plus vendre cet article
          </button>
        )}
      </div>
    </>
  );
}
