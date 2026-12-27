import { useState } from "react";

import { formaterF, nouvelId, type Bureau, type Collegue, type Entreprise, type Visite } from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { date, Erreur, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { ChoixCollegue } from "./ChoixCollegue.tsx";

export function Visiteurs({ etat }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <p>Ce service n’est pas ouvert pour cette activité.</p>;
  const partis = bureau.visites.filter((v) => v.depart !== null);
  return (
    <>
      <h1>Registre des visiteurs</h1>
      <SurPlace visites={bureau.visites} />
      <Arrivee entreprise={e} />
      {partis.length > 0 && (
        <section className="pile">
          <h2>Visites terminées</h2>
          <ul className="liste">
            {partis.slice(0, 100).map((v) => (
              <li key={v.id}>
                <div className="pousse">
                  {v.nom}
                  <p className="doux">
                    {venuVoir(v)}. Le {date(v.arrivee)}, de {heure(v.arrivee)} à {heure(v.depart!)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const venuVoir = (v: Visite) => [v.hote ? `Reçu par ${v.hote.nom}` : "Livraison ou passage", v.motif].filter(Boolean).join(", ");

export function SurPlace({ visites }: { visites: Visite[] }) {
  const presents = visites.filter((v) => v.depart === null);
  const { enCours, erreur, lancer } = useAction();
  return (
    <section className="pile">
      <h2>Sur place ({presents.length})</h2>
      <Erreur texte={erreur} />
      {presents.length === 0 ? (
        <p className="doux">Aucun visiteur en ce moment.</p>
      ) : (
        <ul className="liste">
          {presents.map((v) => (
            <li key={v.id}>
              <div className="pousse">
                {v.nom}
                <p className="doux">
                  {venuVoir(v)}. Entré à {heure(v.arrivee)}
                  {new Date(v.arrivee).toDateString() !== new Date().toDateString() && ` le ${date(v.arrivee)}`}
                </p>
                {v.telephone && <a href={`tel:${v.telephone}`}>{v.telephone}</a>}
              </div>
              <button
                className="bouton creux"
                disabled={enCours}
                aria-label={`Sortie de ${v.nom}`}
                onClick={() => void lancer(() => noter("visite.depart", { visiteId: v.id, hote: v.hote }))}
              >
                Sortie
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Arrivee({ entreprise }: { entreprise: Entreprise }) {
  const [hote, definirHote] = useState<Collegue | null>(null);
  const [entre, definirEntre] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onChange={() => definirEntre(null)}
      onSubmit={(ev) => {
        ev.preventDefault();
        const formulaire = ev.currentTarget;
        const f = new FormData(formulaire);
        void lancer(async () => {
          const nom = String(f.get("nom")).trim();
          await noter("visite.arrivee", {
            visiteId: nouvelId(),
            nom,
            telephone: String(f.get("telephone")),
            motif: String(f.get("motif")),
            hote: hote && { id: hote.id, nom: hote.nom },
          });
          formulaire.reset();
          definirHote(null);
          definirEntre(hote ? `${nom} est noté. ${hote.nom} est prévenu dans son application.` : `${nom} est noté.`);
        });
      }}
    >
      <h2>Nouvelle visite</h2>
      <label className="champ">
        Nom du visiteur
        <input name="nom" required pattern=".*\S.*" maxLength={160} autoComplete="off" />
      </label>
      <ChoixCollegue
        titre="Personne visitée"
        equipe={entreprise.equipe}
        choisi={hote}
        choisir={definirHote}
        vide="Une livraison, ou personne en particulier"
      />
      <label className="champ">
        Motif (facultatif)
        <input name="motif" maxLength={300} autoComplete="off" />
      </label>
      <label className="champ">
        Téléphone (facultatif)
        <input name="telephone" type="tel" inputMode="tel" maxLength={40} autoComplete="off" />
      </label>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer l’entrée
      </button>
      {entre && (
        <p className="message bien" role="status">
          {entre}
        </p>
      )}
    </form>
  );
}

/** Vu par la personne attendue, sur son propre téléphone. */
export function VisiteurAttend({ bureau, entreprise }: { bureau: Bureau; entreprise: Entreprise }) {
  const attendent = bureau.visites.filter((v) => v.depart === null && v.hote && v.hote.id === entreprise.moi?.id);
  return attendent.map((v) => (
    <p key={v.id} className="message" role="status">
      {v.nom} est là pour vous depuis {heure(v.arrivee)}
      {v.motif && `, pour : ${v.motif}`}.
    </p>
  ));
}

/** Ce que cette personne doit encore sur ses avances. */
export function MonAvance({ bureau, entreprise }: { bureau: Bureau; entreprise: Entreprise }) {
  const a = bureau.avances.find((x) => x.id === entreprise.moi?.id);
  return a ? <p>Avance restant à retenir : {formaterF(a.reste)}.</p> : null;
}
