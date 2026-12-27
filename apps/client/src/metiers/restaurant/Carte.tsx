import { useEffect, useState } from "react";

import { formaterF, jourDe, nouvelId, POSTES, RUBRIQUES, type Plat, type Poste } from "@fiessou/noyau";

import { noter, noterTout } from "../../magasin.ts";
import { entier, Erreur, grouper, useAction, type PropsEcran } from "../../outils.tsx";
import { Photo, preparerPhoto } from "./Photo.tsx";

export const epuiser = (plat: Plat, epuise: boolean) => noter("plat.epuise", { articleId: plat.id, jour: jourDe(Date.now()), epuise });

export const parRubrique = (plats: Plat[]) => grouper(plats, (p) => p.rubrique);

export function Carte({ etat }: PropsEcran) {
  const { plats } = etat.restaurant!;
  const [choix, definirChoix] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const gestion = etat.entreprise!.role !== "vendeur";
  const plat = plats.find((p) => p.id === choix) ?? null;
  if (choix === "nouveau" || plat) return <Fiche key={choix} plat={plat} fermer={() => definirChoix(null)} />;
  return (
    <>
      <div className="entre">
        <h1>Le menu</h1>
        {gestion && plats.length > 0 && (
          <button className="bouton" onClick={() => definirChoix("nouveau")}>
            Ajouter un plat
          </button>
        )}
      </div>
      {plats.length === 0 && (
        <>
          <p>Ajoutez vos plats et vos boissons, avec leur photo et leur prix. Prenez la photo avec votre téléphone.</p>
          {gestion && (
            <button className="bouton large" onClick={() => definirChoix("nouveau")}>
              Ajouter mon premier plat
            </button>
          )}
        </>
      )}
      <Erreur texte={erreur} />
      {parRubrique(plats).map(([rubrique, liste]) => (
        <section key={rubrique} className="pile">
          <h2>{rubrique}</h2>
          <ul className="plats">
            {liste.map((p) => (
              <li key={p.id} className={p.epuise ? "epuise" : ""}>
                <Photo plat={p} />
                <div className="serre">
                  <strong>{p.nom}</strong>
                  <span>{formaterF(p.prix)}</span>
                  {p.description && <span className="doux">{p.description}</span>}
                </div>
                <label className="option">
                  <input
                    type="checkbox"
                    checked={!p.epuise}
                    disabled={enCours}
                    onChange={(e) => void lancer(() => epuiser(p, !e.target.checked))}
                  />
                  {p.epuise ? "Épuisé aujourd’hui" : "Disponible"}
                </label>
                {gestion && (
                  <button className="bouton creux" aria-label={`Modifier ${p.nom}`} onClick={() => definirChoix(p.id)}>
                    Modifier
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Fiche({ plat, fermer }: { plat: Plat | null; fermer: () => void }) {
  const [id] = useState(() => plat?.id ?? nouvelId());
  const [image, definirImage] = useState<string | null>(null);
  const [rubrique, definirRubrique] = useState(plat?.rubrique ?? "Plats");
  const { enCours, erreur, lancer } = useAction();
  useEffect(() => void scrollTo(0, 0), []);

  const enregistrer = (f: FormData, retire: boolean) =>
    lancer(async () => {
      const prix = entier(f.get("prix"));
      if (prix === 0) throw new Error("Tapez le prix du plat.");
      const poste: Poste = f.get("poste") === "bar" ? "bar" : "cuisine";
      await noterTout([
        { type: "article.enregistre", corps: { articleId: id, nom: String(f.get("nom")), prix, retire } },
        { type: "plat.enregistre", corps: { articleId: id, rubrique, description: String(f.get("description")), poste } },
        ...(image ? [{ type: "plat.photo", corps: { articleId: id, image } } as const] : []),
      ]);
      fermer();
    });
  return (
    <form
      className="pile etroit"
      onSubmit={(e) => {
        e.preventDefault();
        void enregistrer(new FormData(e.currentTarget), (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "retirer");
      }}
    >
      <h1>{plat?.nom ?? "Nouveau plat"}</h1>
      <div className="grande-photo">
        {image ? <img className="photo" src={image} alt="La photo choisie" /> : <Photo plat={plat ?? { id, nom: "+", photo: null }} />}
        <label className="bouton creux">
          {image || plat?.photo ? "Changer la photo" : "Ajouter une photo"}
          <input
            className="cache"
            type="file"
            accept="image/*"
            onChange={(e) => {
              const fichier = e.target.files?.[0];
              if (fichier) void lancer(async () => definirImage(await preparerPhoto(fichier)));
            }}
          />
        </label>
      </div>
      <label className="champ">
        Nom
        <input name="nom" required pattern=".*\S.*" maxLength={130} defaultValue={plat?.nom} autoComplete="off" />
      </label>
      <label className="champ">
        Prix en F
        <input name="prix" required inputMode="numeric" defaultValue={plat?.prix} autoComplete="off" />
      </label>
      <label className="champ">
        Description (facultatif)
        <input
          name="description"
          maxLength={300}
          defaultValue={plat?.description}
          placeholder="Avec attiéké et tomate fraîche"
          autoComplete="off"
        />
      </label>
      <fieldset>
        <legend>
          <h2>Dans quelle partie du menu ?</h2>
        </legend>
        <div className="pastilles larges">
          {[...new Set([...RUBRIQUES, rubrique])].map((r) => (
            <button key={r} type="button" aria-pressed={rubrique === r} onClick={() => definirRubrique(r)}>
              {r}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset key={rubrique}>
        <legend>
          <h2>Qui le prépare ?</h2>
        </legend>
        {(Object.keys(POSTES) as Poste[]).map((p) => (
          <label key={p} className="option">
            <input
              type="radio"
              name="poste"
              value={p}
              defaultChecked={p === (rubrique === plat?.rubrique ? plat.poste : rubrique === "Boissons" ? "bar" : "cuisine")}
            />
            {POSTES[p]}
          </label>
        ))}
      </fieldset>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <div className="rang">
        <button type="button" className="lien" onClick={fermer}>
          Retour au menu
        </button>
        {plat && (
          <button className="lien" value="retirer" disabled={enCours}>
            Retirer du menu
          </button>
        )}
      </div>
    </form>
  );
}
