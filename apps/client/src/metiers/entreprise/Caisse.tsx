import { useState } from "react";

import { formaterF, MOYENS, type Bureau, type Moyen } from "@fiessou/noyau";

import { noter, noterTout } from "../../magasin.ts";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { somme } from "./commun.tsx";

const DEPART = "Argent de départ";
/** Tant que personne n'a dit combien il y avait au départ, le total ne veut rien dire. */
export const departNote = (b: Bureau) => b.fonds.length > 0;

/** Où est l'argent. Ventes, dépenses et demandes payées font bouger ces chiffres toutes seules. */
export function Caisse({ etat }: PropsEcran) {
  const [ouvert, definirOuvert] = useState(false);
  const { bureau } = etat;
  if (!bureau) return <p>Ce service n’est pas ouvert pour cette activité.</p>;
  if (!departNote(bureau)) return <Depart bureau={bureau} />;
  if (ouvert) return <Mouvement fermer={() => definirOuvert(false)} />;
  return (
    <>
      <h1>Caisse et banque</h1>
      <section className="caisse">
        <span>Argent disponible</span>
        <b>{formaterF(somme(bureau.soldes))}</b>
      </section>
      <ul className="liste">
        {bureau.soldes
          .filter((s) => s.montant !== 0 || s.moyen === "especes" || s.moyen === "banque")
          .map((s) => (
            <li key={s.moyen}>
              <span className="pousse">{s.nom}</span>
              <b>{formaterF(s.montant)}</b>
            </li>
          ))}
      </ul>
      <button className="bouton large" onClick={() => definirOuvert(true)}>
        Ajouter ou déplacer de l’argent
      </button>
      <a className="bouton creux large" href="#depense">
        Noter une dépense directe
      </a>
      <section className="pile">
        <h2>Derniers mouvements entre caisses</h2>
        <ul className="liste">
          {bureau.fonds.slice(0, 30).map((f) => (
            <li key={f.id}>
              <div className="pousse">
                {f.motif}
                <p className="doux">
                  {f.de && f.vers ? `De ${f.de} vers ${f.vers}` : f.vers ? `Ajouté : ${f.vers}` : `Sorti : ${f.de}`}, le {date(f.le)}
                </p>
              </div>
              <b>{formaterF(f.montant)}</b>
            </li>
          ))}
        </ul>
        <p>
          Les ventes et les dépenses sont dans la <a href="#comptes">comptabilité</a>.
        </p>
      </section>
    </>
  );
}

const TOUS = Object.keys(MOYENS) as Moyen[];

function Depart({ bureau }: { bureau: Bureau }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          // Ce qui est déjà noté compte : la personne donne le chiffre qu'elle voit aujourd'hui.
          const operations = TOUS.flatMap((m) => {
            const ecart = entier(f.get(m)) - bureau.soldes.find((s) => s.moyen === m)!.montant;
            if (f.get(m) === "" || ecart === 0) return [];
            const sens = ecart > 0 ? { de: null, vers: m } : { de: m, vers: null };
            return [{ type: "fonds.mouvement", corps: { montant: Math.abs(ecart), ...sens, motif: DEPART } } as const];
          });
          if (operations.length === 0) throw new Error("Tapez au moins un montant.");
          await noterTout(operations);
        });
      }}
    >
      <div className="serre">
        <h1>Combien avez-vous aujourd’hui ?</h1>
        <p>Une seule fois, pour commencer. Ensuite Fiessou suit l’argent tout seul.</p>
      </div>
      {TOUS.map((m) => (
        <label key={m} className="champ">
          {MOYENS[m]}, en F
          <input name={m} inputMode="numeric" autoComplete="off" />
        </label>
      ))}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Commencer
      </button>
    </form>
  );
}

const SENS = {
  deplacer: { nom: "Déplacer", motif: "Retrait à la banque" },
  ajouter: { nom: "Ajouter", motif: "Apport du propriétaire" },
  sortir: { nom: "Sortir", motif: "Retrait du propriétaire" },
} as const;

function Mouvement({ fermer }: { fermer: () => void }) {
  const [sens, definirSens] = useState<keyof typeof SENS>("deplacer");
  const { enCours, erreur, lancer } = useAction();
  const lieu = (nom: string, titre: string, defaut: Moyen) => (
    <label className="champ">
      {titre}
      <select name={nom} defaultValue={defaut}>
        {TOUS.map((m) => (
          <option key={m} value={m}>
            {MOYENS[m]}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const montant = entier(f.get("montant"));
          if (montant === 0) throw new Error("Tapez le montant.");
          const [de, vers] = [f.get("de") as Moyen | null, f.get("vers") as Moyen | null];
          if (de === vers) throw new Error("Choisissez deux endroits différents.");
          await noter("fonds.mouvement", { montant, de, vers, motif: String(f.get("motif")) });
          fermer();
        });
      }}
    >
      <h1>Ajouter ou déplacer de l’argent</h1>
      <div className="onglets" role="group" aria-label="Que faites-vous ?">
        {(Object.keys(SENS) as (keyof typeof SENS)[]).map((s) => (
          <button key={s} type="button" aria-pressed={sens === s} onClick={() => definirSens(s)}>
            {SENS[s].nom}
          </button>
        ))}
      </div>
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      {sens !== "ajouter" && lieu("de", "Pris où ?", "banque")}
      {sens !== "sortir" && lieu("vers", "Mis où ?", "especes")}
      <label className="champ">
        Pour quoi ?
        <input key={sens} name="motif" required pattern=".*\S.*" maxLength={160} defaultValue={SENS[sens].motif} autoComplete="off" />
      </label>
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
