import { useState } from "react";

import { normaliserTelephone, nouvelId, type Compte, type Personne } from "@fiessou/noyau";

import { api } from "../api.ts";
import { Logo } from "../App.tsx";
import { recevoirCompte } from "../magasin.ts";
import { Erreur, useAction } from "../outils.tsx";

/** Commun à toutes les activités : on choisit une personne déjà connue au lieu de la ressaisir. */
export function Personnel({ compte, courante }: { compte: Compte; courante: string | null }) {
  const [choix, definirChoix] = useState<Personne | "nouvelle" | null>(null);
  const nomDe = (id: string) => compte.entreprises.find((e) => e.id === id)?.nom ?? "Autre activité";
  return (
    <>
      <header className="entete">
        <div>
          <a href="#" aria-label="Accueil">
            <Logo />
          </a>
          <strong>Mon personnel</strong>
        </div>
      </header>
      <main className="pile">
        {choix ? (
          <Fiche compte={compte} courante={courante} personne={choix === "nouvelle" ? null : choix} fermer={() => definirChoix(null)} />
        ) : (
          <>
            <div className="serre">
              <h1>Mon personnel</h1>
              <p className="doux">Une seule fiche par personne, même si elle travaille dans plusieurs activités.</p>
            </div>
            <button className="bouton large" onClick={() => definirChoix("nouvelle")}>
              Ajouter une personne
            </button>
            {compte.personnel.length > 0 && (
              <ul className="liste">
                {compte.personnel.map((p) => (
                  <li key={p.id}>
                    <div className="pousse">
                      {p.nom}
                      {p.affectations.map((a) => (
                        <p key={a.entrepriseId} className="doux">
                          {a.poste}, {nomDe(a.entrepriseId)}
                          {p.affectations.length > 1 && a.entrepriseId === p.payeePar && " (paie le salaire)"}
                        </p>
                      ))}
                    </div>
                    <button className="bouton creux" aria-label={`Ouvrir ${p.nom}`} onClick={() => definirChoix(p)}>
                      Ouvrir
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <a href="#activites">Mes activités</a>
          </>
        )}
      </main>
    </>
  );
}

function Fiche({
  compte,
  courante,
  personne,
  fermer,
}: {
  compte: Compte;
  courante: string | null;
  personne: Personne | null;
  fermer: () => void;
}) {
  const [id] = useState(() => personne?.id ?? nouvelId());
  const [postes, definirPostes] = useState<Record<string, string>>(() =>
    personne
      ? Object.fromEntries(personne.affectations.map((a) => [a.entrepriseId, a.poste]))
      : { [courante ?? compte.entreprises[0]!.id]: "" },
  );
  const [payeur, definirPayeur] = useState(personne?.payeePar ?? "");
  const { enCours, erreur, lancer } = useAction();
  const choisies = compte.entreprises.filter((e) => e.id in postes);
  const payeePar = choisies.some((e) => e.id === payeur) ? payeur : (choisies[0]?.id ?? "");

  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const saisi = String(f.get("telephone")).trim();
          const telephone = saisi ? normaliserTelephone(saisi) : null;
          if (saisi && !telephone) throw new Error("Donnez un numéro mobile à 10 chiffres, ou laissez vide.");
          if (choisies.length === 0) throw new Error("Choisissez au moins une activité.");
          const affectations = choisies.map((a) => ({ entrepriseId: a.id, poste: postes[a.id]! }));
          await recevoirCompte(await api.enregistrerPersonne({ id, nom: String(f.get("nom")), telephone, affectations, payeePar }));
          fermer();
        });
      }}
    >
      <h1>{personne?.nom ?? "Nouvelle personne"}</h1>
      <label className="champ">
        Nom
        <input name="nom" required pattern=".*\S.*" maxLength={120} defaultValue={personne?.nom} autoComplete="off" />
      </label>
      <label className="champ">
        Téléphone (facultatif)
        <input name="telephone" type="tel" inputMode="tel" defaultValue={personne?.telephone ?? ""} autoComplete="off" />
      </label>
      <fieldset>
        <legend>
          <h2>Où travaille cette personne ?</h2>
        </legend>
        {compte.entreprises.map((a) => (
          <div key={a.id}>
            <label className="option">
              <input
                type="checkbox"
                checked={a.id in postes}
                onChange={(e) => {
                  const { [a.id]: _, ...autres } = postes;
                  definirPostes(e.target.checked ? { ...autres, [a.id]: "" } : autres);
                }}
              />
              {a.nom}
            </label>
            {a.id in postes && (
              <label className="champ">
                <span className="doux">Son poste chez {a.nom}</span>
                <input
                  required
                  pattern=".*\S.*"
                  maxLength={80}
                  placeholder="Vendeuse, chauffeur, comptable…"
                  value={postes[a.id]}
                  onChange={(e) => definirPostes({ ...postes, [a.id]: e.target.value })}
                />
              </label>
            )}
          </div>
        ))}
      </fieldset>
      {choisies.length > 1 && (
        <fieldset>
          <legend>
            <h2>Qui paie son salaire ?</h2>
          </legend>
          {choisies.map((a) => (
            <label key={a.id} className="option">
              <input type="radio" name="payeur" checked={payeePar === a.id} onChange={() => definirPayeur(a.id)} />
              {a.nom}
            </label>
          ))}
        </fieldset>
      )}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {enCours ? "Un instant…" : "Enregistrer"}
      </button>
      <button type="button" className="lien" onClick={fermer}>
        Retour
      </button>
    </form>
  );
}
