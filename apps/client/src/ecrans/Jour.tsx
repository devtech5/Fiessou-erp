import { useState } from "react";

import { formaterF, MOYENS, type Moyen } from "@fiessou/noyau";

import { noter } from "../magasin.ts";
import { date, entier, Erreur, heure, useAction, type PropsEcran } from "../outils.tsx";

export function Jour({ etat }: PropsEcran) {
  const { encaisse, depense, ecritures } = etat.jour;
  const du = etat.dettes.reduce((s, d) => s + d.montant, 0);
  return (
    <>
      <section className="caisse">
        <span>Encaissé aujourd’hui</span>
        <b>{formaterF(encaisse)}</b>
        {depense > 0 && <span>Dépensé : {formaterF(depense)}</span>}
      </section>
      <nav className="gros" aria-label="Actions">
        <a className="premier" href="#vendre">
          Vendre
        </a>
        <a href="#depense">J’ai dépensé</a>
        <a href="#credits">{du > 0 ? `On me doit ${formaterF(du)}` : "Crédits"}</a>
        <a href="#articles">Mes articles</a>
        <a href="#reglages">Synchroniser</a>
      </nav>
      <section className="pile">
        <h2>Aujourd’hui</h2>
        {ecritures.length === 0 ? (
          <p className="doux">Votre première vente s’affichera ici.</p>
        ) : (
          <ul className="liste">
            {ecritures.map((e) => (
              <li key={e.id}>
                <div className="pousse">
                  {e.libelle}
                  <p className="doux">
                    {heure(e.le)}, {e.moyen}
                    {e.attente && ", gardé ici"}
                  </p>
                </div>
                <b>
                  {e.genre === "depense" && "− "}
                  {formaterF(e.montant)}
                </b>
                {(e.genre === "vente" || e.genre === "credit") && (
                  <a className="lien" href={`#ticket-${e.id}`} aria-label={`Ticket de ${e.libelle}`}>
                    Ticket
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

const MOTIFS = ["Marchandise", "Transport", "Loyer", "Électricité, eau", "Salaire", "Autre"];

export function Depense() {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const montant = entier(f.get("montant"));
          if (montant === 0) throw new Error("Tapez le montant dépensé.");
          await noter("depense", { montant, motif: String(f.get("motif")) });
          location.hash = "";
        });
      }}
    >
      <h1>Combien avez-vous dépensé ?</h1>
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      <fieldset>
        <legend>Pour quoi ?</legend>
        {MOTIFS.map((m, i) => (
          <label key={m} className="option">
            <input type="radio" name="motif" value={m} defaultChecked={i === 0} />
            {m}
          </label>
        ))}
      </fieldset>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Noter la dépense
      </button>
    </form>
  );
}

export function Credits({ etat }: PropsEcran) {
  const [client, definirClient] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const dette = etat.dettes.find((d) => d.client === client);

  if (dette) {
    return (
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const moyen = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") as Moyen;
          void lancer(async () => {
            const montant = entier(f.get("montant"));
            if (montant === 0 || montant > dette.montant) throw new Error(`Tapez un montant entre 1 F et ${formaterF(dette.montant)}.`);
            await noter("credit.regle", { client: dette.client, montant, moyen });
            definirClient(null);
          });
        }}
      >
        <h1>{dette.client} paie combien ?</h1>
        <label className="champ">
          Montant en F
          <input className="montant" name="montant" inputMode="numeric" autoComplete="off" defaultValue={dette.montant} required />
        </label>
        <Erreur texte={erreur} />
        <div className="choix">
          {(Object.keys(MOYENS) as Moyen[]).map((m) => (
            <button key={m} value={m} className={m === "especes" ? "plein" : ""} disabled={enCours}>
              {MOYENS[m]}
            </button>
          ))}
        </div>
        <button type="button" className="lien" onClick={() => definirClient(null)}>
          Retour
        </button>
      </form>
    );
  }
  return (
    <>
      <h1>On me doit {formaterF(etat.dettes.reduce((s, d) => s + d.montant, 0))}</h1>
      {etat.dettes.length === 0 ? (
        <p className="doux">Personne ne vous doit d’argent.</p>
      ) : (
        <ul className="liste">
          {etat.dettes.map((d) => (
            <li key={d.client}>
              <div className="pousse">
                {d.client}
                <p className="doux">Depuis le {date(d.depuis)}</p>
              </div>
              <b>{formaterF(d.montant)}</b>
              <button className="bouton creux" onClick={() => definirClient(d.client)}>
                A payé
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
