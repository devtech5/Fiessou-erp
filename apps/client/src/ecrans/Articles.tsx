import { useState, type FormEvent } from "react";

import { comparerVariantes, formaterF, nouvelId, POINTURES, TAILLES_VETEMENT } from "@fiessou/noyau";

import { noterTout } from "../magasin.ts";
import { entier, Erreur, useAction, type PropsEcran } from "../outils.tsx";
import { enRayons, type Rayon } from "../rayon.ts";

export function Articles({ etat }: PropsEcran) {
  const [choix, definirChoix] = useState<string | null>(null);
  const rayons = enRayons(etat.articles);
  const rayon = rayons.find((r) => r.cle === choix);
  const fermer = () => definirChoix(null);
  if (choix === "nouveau") return <Nouveau fermer={fermer} />;
  if (rayon) return <Fiche key={rayon.cle} rayon={rayon} fermer={fermer} />;
  return (
    <>
      <h1>Mes articles</h1>
      <button className="bouton large" onClick={() => definirChoix("nouveau")}>
        Ajouter un article
      </button>
      {rayons.length === 0 ? (
        <p className="doux">Vous pouvez aussi vendre sans article, en tapant juste le montant.</p>
      ) : (
        <ul className="liste">
          {rayons.map((r) => (
            <li key={r.cle}>
              <div className="pousse">
                {r.nom}
                <p className="doux">
                  {formaterF(r.prix)}, {resumeStock(r)}
                </p>
              </div>
              <button className="bouton creux" aria-label={`Ouvrir ${r.nom}`} onClick={() => definirChoix(r.cle)}>
                Ouvrir
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function resumeStock(r: Rayon) {
  const comptes = r.articles.filter((a) => a.suivi);
  if (comptes.length === 0) return "pas encore compté";
  const total = comptes.reduce((s, a) => s + a.stock, 0);
  const finies = r.modeleId ? comptes.filter((a) => a.stock <= 0).map((a) => a.variante) : [];
  return `${total} en stock${finies.length > 0 ? `, fini en ${finies.join(", ")}` : ""}`;
}

const GENRES = { sans: "Non", pointures: "Des pointures", tailles: "Des tailles" } as const;

/** Une case vide veut dire « pas compté », zéro veut dire « il n'y en a plus ». */
const saisie = (f: FormData, nom: string) => {
  const texte = String(f.get(nom) ?? "").trim();
  return texte === "" ? null : entier(texte);
};

function Nouveau({ fermer }: { fermer: () => void }) {
  const [genre, definirGenre] = useState<keyof typeof GENRES>("sans");
  const [choisies, definirChoisies] = useState<string[]>([]);
  const { enCours, erreur, lancer } = useAction();

  const enregistrer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void lancer(async () => {
      if (genre !== "sans" && choisies.length === 0) throw new Error("Choisissez au moins une pointure ou une taille.");
      const modeleId = nouvelId();
      const variantes = genre === "sans" ? [null] : choisies;
      await noterTout(
        variantes.flatMap((variante) => {
          const articleId = nouvelId();
          const stock = saisie(f, `stock-${variante ?? ""}`);
          const modele = variante ? { id: modeleId, variante } : null;
          return [
            {
              type: "article.enregistre",
              corps: { articleId, nom: String(f.get("nom")), prix: entier(f.get("prix")), retire: false, modele },
            } as const,
            ...(stock === null ? [] : [{ type: "stock.mouvement", corps: { articleId, ecart: stock, motif: "comptage" } } as const]),
          ];
        }),
      );
      fermer();
    });
  };

  return (
    <form className="pile" onSubmit={enregistrer}>
      <h1>Nouvel article</h1>
      <NomEtPrix />
      <fieldset>
        <legend>
          <h2>A-t-il des pointures ou des tailles ?</h2>
        </legend>
        {(Object.keys(GENRES) as (keyof typeof GENRES)[]).map((g) => (
          <label key={g} className="option">
            <input
              type="radio"
              name="genre"
              checked={genre === g}
              onChange={() => {
                definirGenre(g);
                definirChoisies([]);
              }}
            />
            {GENRES[g]}
          </label>
        ))}
      </fieldset>
      {genre !== "sans" && (
        <Pastilles options={genre === "pointures" ? POINTURES : TAILLES_VETEMENT} choisies={choisies} choisir={definirChoisies} />
      )}
      {genre === "sans" ? (
        <label className="champ">
          Combien en avez-vous ? (facultatif)
          <input name="stock-" inputMode="numeric" autoComplete="off" />
        </label>
      ) : (
        choisies.length > 0 && (
          <fieldset>
            <legend>
              <h2>Combien de chaque ? (facultatif)</h2>
            </legend>
            <div className="quantites">
              {choisies.map((v) => (
                <label key={v} className="champ">
                  {v}
                  <input name={`stock-${v}`} inputMode="numeric" autoComplete="off" />
                </label>
              ))}
            </div>
          </fieldset>
        )
      )}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <button type="button" className="lien" onClick={fermer}>
        Retour
      </button>
    </form>
  );
}

const NomEtPrix = ({ rayon }: { rayon?: Rayon }) => (
  <>
    <label className="champ">
      Nom
      <input name="nom" required pattern=".*\S.*" maxLength={130} defaultValue={rayon?.nom} autoComplete="off" />
    </label>
    <label className="champ">
      Prix de vente en F
      <input name="prix" required inputMode="numeric" defaultValue={rayon?.prix} autoComplete="off" />
    </label>
  </>
);

function Pastilles({ options, choisies, choisir }: { options: string[]; choisies: string[]; choisir: (v: string[]) => void }) {
  return (
    <div className="pastilles" role="group" aria-label="Pointures ou tailles">
      {options.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={choisies.includes(v)}
          onClick={() => choisir(choisies.includes(v) ? choisies.filter((x) => x !== v) : [...choisies, v].sort(comparerVariantes))}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

function Fiche({ rayon, fermer }: { rayon: Rayon; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  const [ajout, definirAjout] = useState<string[] | null>(null);
  const { articles, modeleId } = rayon;
  const compte = articles.some((a) => a.suivi);
  const reserve = articles.reduce((s, a) => s + (a.suivi ? Math.max(0, a.stock - a.disponible) : 0), 0);

  const enregistrer = (nom: string, prix: number, retire = false) =>
    lancer(async () => {
      await noterTout(
        articles.map((a) => ({
          type: "article.enregistre" as const,
          corps: { articleId: a.id, nom, prix, retire, modele: modeleId ? { id: modeleId, variante: a.variante! } : null },
        })),
      );
      fermer();
    });

  const bouger = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const comptage = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "comptage";
    void lancer(async () => {
      const mouvements = articles.flatMap((a) => {
        const n = saisie(f, a.id);
        if (n === null) return [];
        return [
          {
            type: "stock.mouvement" as const,
            corps: { articleId: a.id, ecart: comptage ? n - a.stock : n, motif: comptage ? ("comptage" as const) : ("entree" as const) },
          },
        ];
      });
      if (mouvements.length === 0) throw new Error("Tapez au moins une quantité.");
      await noterTout(mouvements);
      fermer();
    });
  };

  const ajouterVariantes = () =>
    lancer(async () => {
      if (!ajout || ajout.length === 0) throw new Error("Choisissez au moins une pointure ou une taille.");
      await noterTout(
        ajout.map((variante) => ({
          type: "article.enregistre" as const,
          corps: { articleId: nouvelId(), nom: rayon.nom, prix: rayon.prix, retire: false, modele: { id: modeleId!, variante } },
        })),
      );
      definirAjout(null);
    });
  const presentes = articles.map((a) => a.variante!);
  const possibles = (presentes.some((v) => TAILLES_VETEMENT.includes(v)) ? TAILLES_VETEMENT : POINTURES).filter(
    (v) => !presentes.includes(v),
  );

  return (
    <>
      <h1>{rayon.nom}</h1>
      <Erreur texte={erreur} />
      <form className="pile" onSubmit={bouger}>
        <div className="serre">
          <h2>{rayon.articles.some((a) => a.suivi) ? resumeStock(rayon) : "Stock pas encore compté"}</h2>
          {reserve > 0 && <p className="doux">Dont {reserve} gardés pour vos autres appareils.</p>}
        </div>
        <div className={modeleId ? "quantites" : ""}>
          {articles.map((a) => (
            <label key={a.id} className="champ">
              {a.variante ? `${a.variante} : ${a.suivi ? a.stock : "?"}` : "Quantité"}
              <input name={a.id} inputMode="numeric" autoComplete="off" />
            </label>
          ))}
        </div>
        <div className="rang">
          {compte && (
            <button className="bouton creux pousse" value="entree" disabled={enCours}>
              J’en ai reçu
            </button>
          )}
          <button className="bouton creux pousse" value="comptage" disabled={enCours}>
            J’ai compté
          </button>
        </div>
      </form>
      {modeleId &&
        (ajout ? (
          <section className="pile">
            <h2>Ajouter des pointures ou des tailles</h2>
            <Pastilles options={possibles} choisies={ajout} choisir={definirAjout} />
            <button className="bouton creux" disabled={enCours} onClick={() => void ajouterVariantes()}>
              Ajouter
            </button>
          </section>
        ) : (
          possibles.length > 0 && (
            <button className="lien" onClick={() => definirAjout([])}>
              Ajouter des pointures ou des tailles
            </button>
          )
        ))}
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void enregistrer(String(f.get("nom")), entier(f.get("prix")));
        }}
      >
        <h2>Nom et prix</h2>
        <NomEtPrix rayon={rayon} />
        <button className="bouton creux" disabled={enCours}>
          Enregistrer
        </button>
      </form>
      <div className="rang">
        <button className="lien" onClick={fermer}>
          Retour
        </button>
        <button className="lien" disabled={enCours} onClick={() => void enregistrer(rayon.nom, rayon.prix, true)}>
          Ne plus vendre cet article
        </button>
      </div>
    </>
  );
}
