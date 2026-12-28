import { useState } from "react";

import {
  coutMoyen,
  formaterF,
  jourLong,
  joursEntreDates,
  MOTIFS_SORTIE,
  niveauPeremption,
  nomComplet,
  nouvelId,
  type Etat,
  type Lot,
  type MotifSortie,
  type Peremption,
} from "@fiessou/noyau";

import { ChercherDans } from "../../ecrans/Page.tsx";
import { noter, noterTout } from "../../magasin.ts";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, Choisir, pluriel } from "../entreprise/commun.tsx";
import { ChoixArticle } from "./ChoixArticle.tsx";

const NIVEAUX: Record<Exclude<Peremption, "bon">, string> = {
  perime: "Périmés, à sortir du stock",
  critique: "Périment dans les 30 jours",
  proche: "Périment dans les 90 jours",
};
const enStock = (lots: readonly Lot[]) => lots.filter((l) => l.reste > 0);

export function Lots({ etat, argument }: PropsEcran) {
  const [recherche, definirRecherche] = useState("");
  if (argument === "nouveau") return <Reception etat={etat} />;
  const seul = etat.lots.find((l) => l.id === argument);
  if (seul) return <UnLot etat={etat} lot={seul} />;
  const cherche = recherche.trim().toLowerCase();
  const montres = etat.lots.filter((l) => !cherche || `${l.article} ${l.numero} ${l.fournisseur}`.toLowerCase().includes(cherche));
  const presents = enStock(montres);
  const finis = montres.filter((l) => l.reste === 0);
  const jour = aujourdhui();
  return (
    <>
      <h1>Lots et péremptions</h1>
      <a className="bouton large" href="#lots-nouveau">
        Réceptionner un lot
      </a>
      {etat.lots.length > 8 && (
        <ChercherDans titre="Article, numéro de lot ou fournisseur" valeur={recherche} changer={definirRecherche} />
      )}
      {etat.lots.length === 0 && (
        <p className="doux">Aucun lot. Réceptionnez un arrivage avec son numéro et sa date de péremption : Fiessou vous prévient à temps.</p>
      )}
      {(Object.keys(NIVEAUX) as (keyof typeof NIVEAUX)[]).map((n) => (
        <Section key={n} titre={NIVEAUX[n]} lots={presents.filter((l) => niveauPeremption(l.peremption, jour) === n)} />
      ))}
      <Section titre="Bons à vendre" lots={presents.filter((l) => niveauPeremption(l.peremption, jour) === "bon")} />
      {finis.length > 0 && (
        <details>
          <summary>Lots épuisés ({finis.length})</summary>
          <ListeLots lots={finis.slice(0, 200)} />
        </details>
      )}
    </>
  );
}

const Section = ({ titre, lots }: { titre: string; lots: Lot[] }) =>
  lots.length > 0 && (
    <section className="pile">
      <h2>
        {titre} ({lots.length})
      </h2>
      <ListeLots lots={lots} />
    </section>
  );

function echeance(l: Lot) {
  if (!l.peremption) return "Sans date de péremption";
  const jours = joursEntreDates(aujourdhui(), l.peremption);
  const suite = jours < 0 ? "périmé" : jours <= 90 ? `dans ${pluriel(jours, "jour")}` : "";
  return [jourLong(l.peremption), suite].filter(Boolean).join(", ");
}

const ListeLots = ({ lots }: { lots: Lot[] }) => (
  <ul className="liste">
    {lots.map((l) => (
      <li key={l.id}>
        <div className="pousse">
          <a href={`#lots-${l.id}`}>{l.article}</a>
          <p className="doux">
            Lot {l.numero}. {echeance(l)}
          </p>
        </div>
        <b>{l.reste}</b>
      </li>
    ))}
  </ul>
);

function UnLot({ etat, lot }: { etat: Etat; lot: Lot }) {
  const [sortir, definirSortir] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const perime = niveauPeremption(lot.peremption, aujourdhui()) === "perime";
  const cout = etat.articles.find((a) => a.id === lot.articleId)?.cout;
  return (
    <>
      <div className="serre">
        <h1>{lot.article}</h1>
        <p>Lot {lot.numero}</p>
      </div>
      <section className="caisse">
        <span>Reste en stock</span>
        <b>
          {lot.reste} sur {lot.recu}
        </b>
        {cout != null && lot.reste > 0 && <span>soit {formaterF(cout * lot.reste)} au coût de revient</span>}
      </section>
      <ul className="somme carte">
        <li>
          <span className="doux">Péremption</span> <b>{echeance(lot)}</b>
        </li>
        <li>
          <span className="doux">Reçu le</span> <b>{date(lot.le)}</b>
        </li>
        {lot.fournisseur && (
          <li>
            <span className="doux">Fournisseur</span> <b>{lot.fournisseur}</b>
          </li>
        )}
      </ul>
      {lot.reste > 0 && !sortir && (
        <button className={perime ? "bouton large" : "bouton creux large"} onClick={() => definirSortir(true)}>
          Sortir du stock
        </button>
      )}
      {sortir && (
        <form
          className="carte pile"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void lancer(async () => {
              const quantite = entier(f.get("quantite"));
              if (quantite === 0 || quantite > lot.reste) throw new Error(`Indiquez une quantité entre 1 et ${lot.reste}.`);
              await noter("lot.sorti", {
                lotId: lot.id,
                articleId: lot.articleId,
                nom: lot.article,
                quantite,
                motif: f.get("motif") as MotifSortie,
                note: String(f.get("note")),
              });
              definirSortir(false);
            });
          }}
        >
          <Champ titre="Quantité à sortir" name="quantite" inputMode="numeric" defaultValue={lot.reste} required />
          <Choisir titre="Motif" nom="motif" options={MOTIFS_SORTIE} defaut={perime ? "perime" : "casse"} />
          <Champ titre="Précision (facultatif)" name="note" maxLength={300} />
          <Erreur texte={erreur} />
          <button className="bouton" disabled={enCours}>
            Sortir du stock
          </button>
          <button type="button" className="lien" onClick={() => definirSortir(false)}>
            Annuler
          </button>
        </form>
      )}
      <section className="pile">
        <h2>Où est parti ce lot</h2>
        {lot.sorties.length === 0 ? (
          <p className="doux">Rien n’en est encore sorti.</p>
        ) : (
          <ul className="liste">
            {lot.sorties.map((s, i) => (
              <li key={i}>
                <div className="pousse">
                  {s.client ?? s.libelle}
                  <p className="doux">
                    {s.client ? `${s.libelle}, le` : "Le"} {date(s.le)}
                  </p>
                </div>
                <b>{s.quantite}</b>
              </li>
            ))}
          </ul>
        )}
        <p className="doux">
          Fiessou suppose que le lot qui périme le premier est vendu le premier. Servez vos clients dans cet ordre pour que ce suivi soit juste.
        </p>
      </section>
      <a className="retour" href="#lots">Retour aux lots</a>
    </>
  );
}

function Reception({ etat }: { etat: Etat }) {
  const { enCours, erreur, lancer } = useAction();
  const [articleId, definirArticle] = useState("");
  const [sansDate, definirSansDate] = useState(false);
  const fournisseurs = etat.fiches.filter((f) => f.registre === "fournisseurs").map((f) => String(f.valeurs.nom));
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const a = etat.articles.find((x) => x.id === articleId);
          const quantite = entier(f.get("quantite"));
          if (!a) throw new Error("Choisissez l’article.");
          if (quantite === 0) throw new Error("Indiquez la quantité reçue.");
          const prix = String(f.get("cout")).trim();
          await noterTout([
            {
              type: "lot.recu",
              corps: {
                lotId: nouvelId(),
                articleId,
                nom: nomComplet(a),
                numero: String(f.get("numero")),
                peremption: sansDate ? null : String(f.get("peremption")) || null,
                quantite,
                fournisseur: String(f.get("fournisseur")).slice(0, 60),
              },
            },
            ...(prix === ""
              ? []
              : [{ type: "article.cout" as const, corps: { articleId, cout: coutMoyen(a.stock, a.cout, quantite, entier(prix)) } }]),
          ]);
          location.hash = "lots";
        });
      }}
    >
      <h1>Réceptionner un lot</h1>
      {etat.articles.length === 0 ? (
        <p>
          Créez d’abord l’article dans le <a href="#articles">stock</a>.
        </p>
      ) : (
        <ChoixArticle articles={etat.articles} valeur={articleId} choisir={definirArticle} />
      )}
      <Champ titre="Numéro de lot" name="numero" required pattern=".*\S.*" maxLength={60} />
      {!sansDate && <Champ titre="Date de péremption" name="peremption" type="date" required />}
      <label className="option">
        <input type="checkbox" checked={sansDate} onChange={(e) => definirSansDate(e.target.checked)} />
        Cet article ne périme pas
      </label>
      <Champ titre="Quantité reçue" name="quantite" inputMode="numeric" required />
      <Champ titre="Coût d’une unité en F (facultatif)" name="cout" inputMode="numeric" />
      <Champ titre="Fournisseur (facultatif)" name="fournisseur" maxLength={60} list="fournisseurs" />
      <datalist id="fournisseurs">
        {fournisseurs.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <p className="doux">La quantité entre en stock. Le coût de l’article devient la moyenne entre l’ancien stock et cet arrivage.</p>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Entrer en stock
      </button>
      <a className="retour" href="#lots">Annuler</a>
    </form>
  );
}
