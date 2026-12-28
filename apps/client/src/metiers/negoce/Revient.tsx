import { useState } from "react";

import {
  calculerRevient,
  COEFFICIENT_VENTE,
  coutMoyen,
  DEVISES,
  formaterF,
  FRAIS_COURANTS,
  nomComplet,
  nouvelId,
  type Devise,
  type Etat,
  type Revient as Calcul,
} from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { Champ, Choisir, Feuille, Lignes } from "../entreprise/commun.tsx";

/** « 655,957 » tapé au clavier, rendu en entier avec ce nombre de décimales. */
function decimal(texte: string, decimales: number): number {
  const [entiere = "", reste = ""] = texte.replace(/\s/g, "").replace(".", ",").split(",");
  const chiffres = `${entiere.replace(/\D/g, "")}${reste.replace(/\D/g, "").slice(0, decimales).padEnd(decimales, "0")}`;
  return Number(chiffres) || 0;
}
const virgule = (n: number, decimales: number) =>
  (n / 10 ** decimales).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: decimales });

export function Revient({ etat, argument }: PropsEcran) {
  if (argument === "nouveau") return <Nouveau etat={etat} />;
  const seul = etat.revients.find((r) => r.id === argument);
  if (seul) return <UnCalcul etat={etat} r={seul} />;
  return (
    <>
      <h1>Prix de revient</h1>
      <a className="bouton large" href="#revient-nouveau">
        Nouveau calcul
      </a>
      {etat.revients.length === 0 ? (
        <p className="doux">
          À l’arrivée d’une marchandise, indiquez son prix d’achat et tous les frais. Fiessou répartit les frais et propose le prix de vente.
        </p>
      ) : (
        <ul className="liste">
          {etat.revients.map((r) => (
            <li key={r.id}>
              <div className="pousse">
                <a href={`#revient-${r.id}`}>{r.reference || r.fournisseur || r.numero || "Arrivage"}</a>
                <p className="doux">{[r.numero, r.reference && r.fournisseur, `le ${date(r.le)}`].filter(Boolean).join(", ")}</p>
              </div>
              <b>{formaterF(calculerRevient(r).revient)}</b>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface Saisie {
  nom: string;
  articleId: string | null;
  quantite: number;
  prix: string;
}
const VIDE: Saisie = { nom: "", articleId: null, quantite: 1, prix: "" };

function Nouveau({ etat }: { etat: Etat }) {
  const [devise, definirDevise] = useState<Devise>("XOF");
  const [taux, definirTaux] = useState("1");
  const [coefficient, definirCoefficient] = useState(virgule(COEFFICIENT_VENTE, 4));
  const [lignes, definirLignes] = useState<Saisie[]>([VIDE]);
  const [frais, definirFrais] = useState(FRAIS_COURANTS.map((libelle) => ({ libelle: libelle as string, montant: 0 })));
  const { enCours, erreur, lancer } = useAction();
  const changer = (i: number, partie: Partial<Saisie>) => definirLignes(lignes.map((l, j) => (i === j ? { ...l, ...partie } : l)));
  const saisie = {
    devise,
    taux: decimal(taux, 3),
    coefficient: decimal(coefficient, 4),
    lignes: lignes.filter((l) => l.nom.trim() && l.quantite > 0).map(({ prix, ...l }) => ({ ...l, prix: decimal(prix, 2) })),
    frais: frais.filter((f) => f.montant > 0),
  };
  const calcul = calculerRevient(saisie);
  const fournisseurs = etat.fiches.filter((f) => f.registre === "fournisseurs").map((f) => String(f.valeurs.nom));
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          if (calcul.achat === 0) throw new Error("Indiquez au moins un article, sa quantité et son prix d’achat.");
          if (saisie.taux === 0 || saisie.coefficient === 0) throw new Error("Le taux de change et le coefficient doivent dépasser zéro.");
          const revientId = nouvelId();
          await noterTout([
            {
              type: "revient.enregistre",
              corps: { revientId, reference: String(f.get("reference")), fournisseur: String(f.get("fournisseur")), ...saisie },
            },
          ]);
          location.hash = `revient-${revientId}`;
        });
      }}
    >
      <h1>Prix de revient d’un arrivage</h1>
      <div className="deux">
        <Champ titre="Référence (facultatif)" name="reference" maxLength={300} placeholder="Conteneur de décembre" />
        <Champ titre="Fournisseur (facultatif)" name="fournisseur" maxLength={160} list="fournisseurs" />
      </div>
      <datalist id="fournisseurs">
        {fournisseurs.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <Choisir
        titre="Monnaie de la facture"
        nom="devise"
        options={DEVISES}
        changer={(d) => {
          definirDevise(d as Devise);
          // Le franc CFA est lié à l'euro par une parité fixe ; les autres taux changent chaque jour.
          definirTaux(d === "XOF" ? "1" : d === "EUR" ? "655,957" : "");
        }}
      />
      {devise !== "XOF" && (
        <Champ titre={`Francs CFA pour 1 ${devise}`} inputMode="decimal" value={taux} onChange={(e) => definirTaux(e.target.value)} required />
      )}
      <section className="pile">
        <h2>Articles achetés</h2>
        <datalist id="articles">
          {etat.articles.map((a) => (
            <option key={a.id} value={nomComplet(a)} />
          ))}
        </datalist>
        {lignes.map((l, i) => (
          <fieldset key={i} className="carte pile">
            <Champ
              titre={`Désignation ${i + 1}`}
              list="articles"
              maxLength={160}
              value={l.nom}
              onChange={(e) =>
                changer(i, { nom: e.target.value, articleId: etat.articles.find((a) => nomComplet(a) === e.target.value)?.id ?? null })
              }
            />
            <div className="deux">
              <Champ
                titre="Quantité"
                inputMode="numeric"
                value={l.quantite || ""}
                onChange={(e) => changer(i, { quantite: entier(e.target.value) })}
              />
              <Champ
                titre={`Prix d’achat unitaire, en ${devise === "XOF" ? "F" : devise}`}
                inputMode="decimal"
                value={l.prix}
                onChange={(e) => changer(i, { prix: e.target.value })}
              />
            </div>
            {lignes.length > 1 && (
              <button type="button" className="lien" onClick={() => definirLignes(lignes.filter((_, j) => j !== i))}>
                Retirer la ligne
              </button>
            )}
          </fieldset>
        ))}
        <button type="button" className="bouton creux" onClick={() => definirLignes([...lignes, VIDE])}>
          Ajouter un article
        </button>
      </section>
      <section className="pile">
        <h2>Frais, en francs CFA</h2>
        <div className="saisie-calcul">
          {frais.map((f, i) => (
            <Champ
              key={f.libelle}
              titre={f.libelle}
              inputMode="numeric"
              value={f.montant || ""}
              onChange={(e) => definirFrais(frais.map((x, j) => (i === j ? { ...x, montant: entier(e.target.value) } : x)))}
            />
          ))}
        </div>
        <p className="doux">FDI : fiche de déclaration à l’importation. AC : attestation de change.</p>
      </section>
      <Champ
        titre="Coefficient de vente (1,25 ajoute 25 % au prix de revient)"
        inputMode="decimal"
        value={coefficient}
        onChange={(e) => definirCoefficient(e.target.value)}
      />
      {calcul.achat > 0 && <Resultat calcul={calcul} />}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer le calcul
      </button>
      <a className="retour" href="#revient">Annuler</a>
    </form>
  );
}

function Resultat({ calcul }: { calcul: ReturnType<typeof calculerRevient> }) {
  return (
    <>
      <ul className="somme carte">
        <li>
          Coût d’achat <b>{formaterF(calcul.achat)}</b>
        </li>
        <li>
          Frais <b>{formaterF(calcul.frais)}</b>
        </li>
        <li className="total">
          Prix de revient global <b>{formaterF(calcul.revient)}</b>
        </li>
        <li>
          Coefficient de revient <b>{virgule(calcul.coefficientRevient, 4)}</b>
        </li>
      </ul>
      <ParArticle calcul={calcul} />
    </>
  );
}

const ParArticle = ({ calcul }: { calcul: ReturnType<typeof calculerRevient> }) => (
  <div className="defile">
    <table className="tableau">
      <thead>
        <tr>
          <th>Article</th>
          <th>Quantité</th>
          <th>Achat</th>
          <th>Revient</th>
          <th>Vente</th>
        </tr>
      </thead>
      <tbody>
        {calcul.lignes.map((l, i) => (
          <tr key={i}>
            <td>{l.nom}</td>
            <td>{l.quantite}</td>
            <td>{formaterF(l.achat)}</td>
            <td>{formaterF(l.cout)}</td>
            <td>{formaterF(l.vente)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

function UnCalcul({ etat, r }: { etat: Etat; r: Calcul }) {
  const { enCours, erreur, lancer } = useAction();
  const [fait, definirFait] = useState<string | null>(null);
  const calcul = calculerRevient(r);
  const connus = calcul.lignes.flatMap((l) => {
    const a = etat.articles.find((x) => x.id === l.articleId);
    return a ? [{ l, a }] : [];
  });
  const appliquer = (message: string, operations: () => Parameters<typeof noterTout>[0]) =>
    void lancer(async () => {
      await noterTout(operations());
      definirFait(message);
    });
  return (
    <>
      <div className="serre">
        <h1>{r.reference || "Prix de revient"}</h1>
        <p className="doux">
          {[r.numero, r.fournisseur, `le ${date(r.le)}`, r.devise !== "XOF" && `1 ${r.devise} = ${virgule(r.taux, 3)} F`].filter(Boolean).join(", ")}
        </p>
      </div>
      <Resultat calcul={calcul} />
      {r.frais.length > 0 && (
        <ul className="somme">
          {r.frais.map((f) => (
            <li key={f.libelle}>
              {f.libelle} <b>{formaterF(f.montant)}</b>
            </li>
          ))}
        </ul>
      )}
      {connus.length > 0 && (
        <section className="pile">
          <h2>Reporter sur les articles</h2>
          <p className="doux">Faites-le une fois l’arrivage entré en stock : le coût devient la moyenne entre l’ancien stock et lui.</p>
          <button
            className="bouton creux large"
            // Deux fois de suite fausserait la moyenne.
            disabled={enCours || fait !== null}
            onClick={() =>
              appliquer("Le coût de revient des articles est à jour.", () =>
                connus.map(({ l, a }) => ({
                  type: "article.cout" as const,
                  // L'arrivage est entré en stock : la quantité d'avant est celle d'aujourd'hui moins lui.
                  corps: { articleId: a.id, cout: coutMoyen(a.stock - l.quantite, a.cout, l.quantite, l.cout) },
                })),
              )
            }
          >
            Mettre à jour le coût des articles
          </button>
          <button
            className="bouton creux large"
            disabled={enCours}
            onClick={() =>
              appliquer("Les prix de vente sont à jour.", () =>
                connus.map(({ l, a }) => ({
                  type: "article.enregistre" as const,
                  corps: {
                    articleId: a.id,
                    nom: a.nom,
                    prix: l.vente,
                    retire: false,
                    modele: a.modeleId ? { id: a.modeleId, variante: a.variante! } : null,
                  },
                })),
              )
            }
          >
            Appliquer les prix de vente calculés
          </button>
          {fait && <p className="message bien">{fait}</p>}
          <Erreur texte={erreur} />
        </section>
      )}
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer le calcul
      </button>
      <a className="retour" href="#revient">Retour aux calculs</a>
      <Feuille entreprise={etat.entreprise!} titre={`Prix de revient ${r.numero ?? ""}`}>
        <Lignes
          lignes={[
            ["Référence", r.reference],
            ["Fournisseur", r.fournisseur],
            ["Coût d’achat", formaterF(calcul.achat)],
            ...r.frais.map((f) => [f.libelle, formaterF(f.montant)] as const),
            ["Prix de revient global", formaterF(calcul.revient)],
            ["Coefficient de revient", virgule(calcul.coefficientRevient, 4)],
          ]}
        />
        <ParArticle calcul={calcul} />
      </Feuille>
    </>
  );
}
