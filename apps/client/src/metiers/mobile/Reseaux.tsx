import { useState } from "react";

import { formaterF, MOYENS, RESEAUX, type EtatMobile, type Reseau } from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { GESTION } from "../ecran.ts";
import { Depart, Mouvement } from "../entreprise/Caisse.tsx";
import { totalUv } from "./resumes.ts";

type Ouvert = "acheter" | "vendre" | "commission" | "reglages" | null;

/** Où sont les UV et les espèces, et comment les réapprovisionner. */
export function Reseaux({ etat }: PropsEcran) {
  const [ouvert, definirOuvert] = useState<Ouvert>(null);
  const { mobile } = etat;
  if (!mobile?.soldes) return <p>Ce module n’est pas ouvert pour cette activité.</p>;
  if (!mobile.ouvert) return <Depart soldes={mobile.soldes} />;
  const fermer = () => definirOuvert(null);
  const premier = RESEAUX.find((r) => mobile.reglages.reseaux[r].actif) ?? "wave";
  if (ouvert === "acheter") return <Mouvement titre="Acheter des UV" de="especes" vers={premier} motif="Achat d’UV" fermer={fermer} />;
  if (ouvert === "vendre") return <Mouvement titre="Vendre des UV" de={premier} vers="especes" motif="Vente d’UV" fermer={fermer} />;
  if (ouvert === "commission") return <Commission mobile={mobile} fermer={fermer} />;
  if (ouvert === "reglages") return <Reglages mobile={mobile} fermer={fermer} />;
  const solde = (m: string) => mobile.soldes!.find((s) => s.moyen === m)!.montant;
  const lignes = [
    ...RESEAUX.filter((r) => mobile.reglages.reseaux[r].actif || solde(r) !== 0).map((r) => ({
      cle: r as string,
      nom: MOYENS[r],
      compte: mobile.reglages.reseaux[r].compte,
    })),
    { cle: "especes", nom: MOYENS.especes, compte: "" },
    { cle: "banque", nom: MOYENS.banque, compte: "" },
  ];
  return (
    <>
      <h1>Réseaux</h1>
      <section className="caisse">
        <span>UV disponibles</span>
        <b>{formaterF(totalUv(mobile))}</b>
      </section>
      <ul className="liste">
        {lignes.map((l) => (
          <li key={l.cle}>
            <div className="pousse">
              {l.nom}
              {l.compte && <p className="doux">Compte {l.compte}</p>}
              {solde(l.cle) < 0 && <p className="precision">Solde négatif : il manque un achat d’UV ou un apport.</p>}
            </div>
            <b>{formaterF(solde(l.cle))}</b>
          </li>
        ))}
      </ul>
      <p className="doux">Comparez avec l’application de chaque opérateur : les chiffres doivent être les mêmes.</p>
      <div className="deux">
        <button className="bouton" onClick={() => definirOuvert("acheter")}>
          Acheter des UV
        </button>
        <button className="bouton creux" onClick={() => definirOuvert("vendre")}>
          Vendre des UV
        </button>
      </div>
      <button className="bouton creux large" onClick={() => definirOuvert("commission")}>
        Commission reçue
      </button>
      {GESTION.includes(etat.entreprise!.role) && (
        <button className="lien" onClick={() => definirOuvert("reglages")}>
          Régler les réseaux, les taux et le plafond
        </button>
      )}
    </>
  );
}

function Commission({ mobile, fermer }: { mobile: EtatMobile; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const montant = entier(f.get("montant"));
          if (montant === 0) throw new Error("Saisissez le montant reçu.");
          await noter("mobile.commission", { reseau: f.get("reseau") as Reseau, montant });
          fermer();
        });
      }}
    >
      <div className="serre">
        <h1>Commission reçue</h1>
        <p>Ce que l’opérateur vous a versé. C’est votre recette : elle entre en comptabilité et sur le solde du réseau.</p>
      </div>
      <label className="champ">
        Réseau
        <select name="reseau">
          {RESEAUX.filter((r) => mobile.reglages.reseaux[r].actif).map((r) => (
            <option key={r} value={r}>
              {MOYENS[r]}
            </option>
          ))}
        </select>
      </label>
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <button type="button" className="retour" onClick={fermer}>
        Retour
      </button>
    </form>
  );
}

/** « 0,5 » devient 50 : cinquante centièmes de pour cent. */
function lireTaux(saisie: FormDataEntryValue | null): number {
  const texte = String(saisie ?? "").trim().replace(",", ".");
  if (!texte) return 0;
  const [, entiers, decimales = ""] = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(texte) ?? [];
  const taux = entiers === undefined ? NaN : Number(entiers) * 100 + Number(decimales.padEnd(2, "0"));
  if (!(taux <= 2000)) throw new Error("Un taux s’écrit comme 0,5 et ne dépasse pas 20.");
  return taux;
}
const ecrireTaux = (taux: number) => (taux === 0 ? "" : String(taux / 100).replace(".", ","));

function Reglages({ mobile, fermer }: { mobile: EtatMobile; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  const { reseaux, plafond } = mobile.reglages;
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const lire = (r: Reseau) => ({
            actif: f.get(`actif-${r}`) !== null,
            compte: String(f.get(`compte-${r}`)),
            taux: lireTaux(f.get(`taux-${r}`)),
          });
          const nouveaux = { wave: lire("wave"), orange: lire("orange"), mtn: lire("mtn"), moov: lire("moov") };
          if (!RESEAUX.some((r) => nouveaux[r].actif)) throw new Error("Gardez au moins un réseau.");
          await noter("mobile.reglages", { plafond: entier(f.get("plafond")) || null, reseaux: nouveaux });
          fermer();
        });
      }}
    >
      <h1>Réglages des réseaux</h1>
      {RESEAUX.map((r) => (
        <fieldset key={r} className="carte">
          <label className="option">
            <input type="checkbox" name={`actif-${r}`} defaultChecked={reseaux[r].actif} />
            <strong>{MOYENS[r]}</strong>
          </label>
          <div className="deux">
            <label className="champ">
              Numéro du compte
              <input name={`compte-${r}`} defaultValue={reseaux[r].compte} maxLength={40} autoComplete="off" />
            </label>
            <label className="champ">
              Commission en %
              <input name={`taux-${r}`} defaultValue={ecrireTaux(reseaux[r].taux)} inputMode="decimal" maxLength={5} autoComplete="off" />
            </label>
          </div>
        </fieldset>
      ))}
      <p className="doux">Le taux est dans votre contrat avec l’opérateur. Il sert seulement à estimer ce qu’il vous doit.</p>
      <label className="champ">
        Plafond d’un agent sans votre accord, en F
        <input name="plafond" inputMode="numeric" defaultValue={plafond ?? ""} autoComplete="off" />
      </label>
      <p className="doux">Laissez vide pour ne pas mettre de plafond.</p>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <button type="button" className="retour" onClick={fermer}>
        Retour
      </button>
    </form>
  );
}
