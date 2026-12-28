import { useState } from "react";

import { formaterF, nomComplet, totalLignes, trouverCode, type Ligne } from "@fiessou/noyau";

import { Icone } from "../icones.tsx";
import { chercherArticles, enRayons } from "../rayon.ts";
import { Montant } from "../mouvement.tsx";
import { Erreur, type PropsEcran } from "../outils.tsx";
import { Encaisser } from "./Encaisser.tsx";
import { useAppareil } from "./Menu.tsx";
import { TitreCarte } from "./Page.tsx";

export function Vendre({ etat }: PropsEcran) {
  const [lignes, definirLignes] = useState<Ligne[]>([]);
  const [saisie, definirSaisie] = useState(0);
  const [clavier, definirClavier] = useState(etat.articles.length === 0);
  const [paie, definirPaie] = useState(false);
  const [payee, definirPayee] = useState(false);
  const [modele, definirModele] = useState<string | null>(null);
  const [recherche, definirRecherche] = useState("");
  const large = useAppareil() === "ordinateur";
  const [inconnu, definirInconnu] = useState<string | null>(null);

  const panier: Ligne[] = saisie > 0 ? [...lignes, { articleId: null, nom: "Vente", prix: saisie, quantite: 1 }] : lignes;
  const total = totalLignes(panier);
  const nombre = lignes.reduce((s, l) => s + l.quantite, 0);
  const quantite = (id: string) => lignes.find((l) => l.articleId === id)?.quantite ?? 0;

  const ajuster = (id: string, ecart: number) => {
    const a = etat.articles.find((x) => x.id === id)!;
    const n = quantite(id) + ecart;
    const autres = lignes.filter((l) => l.articleId !== id);
    definirLignes(n > 0 ? [...autres, { articleId: id, nom: nomComplet(a), prix: a.prix, quantite: n }] : autres);
  };

  // Une douchette tape le code puis valide : l'article entre dans la vente sans toucher l'écran.
  const valider = () => {
    const trouves = chercherArticles(etat.articles, recherche);
    const a = trouverCode(etat.articles, recherche) ?? (trouves.length === 1 ? trouves[0] : undefined);
    if (a) {
      ajuster(a.id, 1);
      definirRecherche("");
      definirInconnu(null);
    } else if (trouves.length === 0) definirInconnu(`Aucun article pour « ${recherche.trim()} ».`);
  };
  const cherche = etat.articles.length > 8 || etat.articles.some((a) => a.detail?.codeBarres);
  const rayons = enRayons(chercherArticles(etat.articles, recherche));
  const ouvert = rayons.find((r) => r.cle === modele);

  const recommencer = () => {
    definirLignes([]);
    definirSaisie(0);
    definirPaie(false);
    definirPayee(false);
  };

  const paiement = paie && (
    <Encaisser
      etat={etat}
      lignes={panier}
      retour={() => definirPaie(false)}
      texteRetour="Modifier la vente"
      payee={() => definirPayee(true)}
      suite={recommencer}
      texteSuite="Nouvelle vente"
    />
  );
  // Le ticket remplace la vente. Avant, le choix du règlement se pose dessus.
  return (
    <>
      {paiement}
      {!payee && (
        <div className="vente">
        <div className="pile">
          <h1>{clavier ? "Montant de la vente" : ouvert ? ouvert.nom : "Nouvelle vente"}</h1>
          {!clavier && ouvert && (
            <>
              <p className="doux">Choisissez la pointure ou la taille. {formaterF(ouvert.prix)}</p>
              <ul className="articles variantes">
                {ouvert.articles.map((a) => (
                  <Tuile
                    key={a.id}
                    titre={a.variante!}
                    n={quantite(a.id)}
                    reste={a.suivi ? a.disponible - quantite(a.id) : null}
                    ajuster={(e) => ajuster(a.id, e)}
                  />
                ))}
              </ul>
              <button className="retour" onClick={() => definirModele(null)}>
                Autres articles
              </button>
            </>
          )}
          {!clavier && !ouvert && cherche && (
            <form
              className="serre"
              onSubmit={(e) => {
                e.preventDefault();
                valider();
              }}
            >
              <label className="recherche-liste">
                <span className="muet">Nom, référence ou code-barres</span>
                <Icone nom="loupe" />
                <input
                  type="search"
                  placeholder="Nom, référence ou code-barres"
                  value={recherche}
                  autoComplete="off"
                  autoFocus={matchMedia("(pointer: fine)").matches}
                  onChange={(e) => {
                    definirRecherche(e.target.value);
                    definirInconnu(null);
                  }}
                />
              </label>
              <Erreur texte={inconnu} />
            </form>
          )}
          {!clavier && !ouvert && (
            <ul className="articles">
              {rayons.map((r) => {
                const n = r.articles.reduce((s, a) => s + quantite(a.id), 0);
                if (r.modeleId) {
                  return (
                    <li key={r.cle}>
                      <button className={n > 0 ? "pris" : ""} onClick={() => definirModele(r.cle)}>
                        <strong>{n > 0 ? `${n} × ${r.nom}` : r.nom}</strong>
                        <span>{formaterF(r.prix)}</span>
                        <span className="doux">Choisir la pointure ou la taille</span>
                      </button>
                    </li>
                  );
                }
                const a = r.articles[0]!;
                return (
                  <Tuile
                    key={r.cle}
                    titre={a.nom}
                    prix={a.prix}
                    n={n}
                    reste={a.suivi ? a.disponible - n : null}
                    ajuster={(e) => ajuster(a.id, e)}
                  />
                );
              })}
            </ul>
          )}
          {clavier && (
            <>
              <p className="total" aria-live="polite">
                {formaterF(saisie)}
              </p>
              <div className="pave">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0"].map((t) => (
                  <button key={t} onClick={() => definirSaisie((v) => (v < 10_000_000 ? Number(`${v}${t}`) : v))}>
                    {t}
                  </button>
                ))}
                <button aria-label="Effacer un chiffre" onClick={() => definirSaisie((v) => Math.floor(v / 10))}>
                  ⌫
                </button>
              </div>
            </>
          )}
          {etat.articles.length > 0 && (
            <button className="lien" onClick={() => definirClavier(!clavier)}>
              {clavier ? "Choisir un article" : "Montant libre"}
            </button>
          )}
          {!large && (
            <div className="colle">
              <button className="bouton large encaisser" disabled={total === 0} onClick={() => definirPaie(true)}>
                {nombre > 0 && (
                  <span key={nombre} className="nombre" aria-hidden="true">
                    {nombre}
                  </span>
                )}
                Encaisser
                {total > 0 && <Montant valeur={total} />}
              </button>
            </div>
          )}
        </div>
        {large && (
          <section className="carte ticket">
            <TitreCarte dessin="facture" titre="Ticket en cours">
              {total > 0 && (
                <button className="lien" onClick={recommencer}>
                  Vider
                </button>
              )}
            </TitreCarte>
            {panier.length === 0 ? (
              <p className="doux">{clavier ? "Saisissez le montant de la vente." : "Touchez un article pour l’ajouter."}</p>
            ) : (
              <ul>
                {panier.map((l) => (
                  <li key={l.articleId ?? "libre"}>
                    <div>
                      <strong>{l.nom}</strong>
                      <p className="doux">
                        {l.quantite} × {formaterF(l.prix)}
                      </p>
                    </div>
                    <b>{formaterF(l.prix * l.quantite)}</b>
                  </li>
                ))}
              </ul>
            )}
            <p className="entre">
              Total
              <b className="total petit">
                <Montant valeur={total} />
              </b>
            </p>
            <button className="bouton large encaisser" disabled={total === 0} onClick={() => definirPaie(true)}>
              Encaisser
              {total > 0 && <span>{formaterF(total)}</span>}
            </button>
          </section>
        )}
        </div>
      )}
    </>
  );
}

function Tuile({
  titre,
  prix,
  n,
  reste,
  ajuster,
}: {
  titre: string;
  prix?: number;
  n: number;
  /** Null si le stock n'est pas compté. */
  reste: number | null;
  ajuster: (ecart: number) => void;
}) {
  return (
    <li>
      <button className={n > 0 ? "pris" : ""} onClick={() => ajuster(1)}>
        <strong>{titre}</strong>
        {prix !== undefined && <span>{formaterF(prix)}</span>}
        {reste !== null && <span className="doux">{reste > 0 ? `${reste} en stock ici` : "Rupture de stock"}</span>}
      </button>
      {n > 0 && <Compte n={n} nom={titre} enlever={() => ajuster(-1)} />}
    </li>
  );
}

/** Combien d'exemplaires sont pris, posé sur la tuile, avec de quoi en enlever un. */
export const Compte = ({ n, nom, enlever }: { n: number; nom: string; enlever: () => void }) => (
  <div className="compte">
    <button aria-label={`Enlever un ${nom}`} onClick={enlever}>
      −
    </button>
    <b key={n} aria-label={`${n} dans la vente`}>
      {n}
    </b>
  </div>
);
