import { useState } from "react";

import {
  aEncaisser,
  alerteDe,
  chauffeurDe,
  enChemin,
  estTrajet,
  formaterF,
  nomDeFiche,
  nouvelId,
  peutCreer,
  registreDe,
  statutDe,
  type Etat,
  type Fiche,
  type Valeurs,
} from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { Erreur, useAction } from "../../outils.tsx";
import { collegues, lien, rangerValeurs, Saisie, valeursDeDepart } from "../entreprise/champs.tsx";
import { aujourdhui, Champ, PasOuvert, pluriel, somme } from "../entreprise/commun.tsx";
import {
  adresseDe,
  EtatFiche,
  operationCreer,
  operationsModifier,
  texteAlerte,
  UneFiche,
  type PropsFormulaire,
} from "../entreprise/Registre.tsx";
import { Joindre, ListeTrajets, parHeure, texte } from "./commun.tsx";

const duJour = (c: Fiche, etat: Etat) =>
  etat.fiches
    .filter((f) => estTrajet(f) && chauffeurDe(f) === c.id && f.valeurs.date === aujourdhui() && statutDe(f)?.clos !== "mal")
    .sort(parHeure);
/** L'argent en espèces que le chauffeur a encaissé aujourd'hui et doit remettre. */
const especesDe = (trajets: readonly Fiche[]) => somme(trajets.flatMap((f) => f.encaissements.filter((x) => x.moyen === "especes")));

export function ListeDesChauffeurs({ etat }: { etat: Etat }) {
  const e = etat.entreprise!;
  const tous = etat.fiches.filter((f) => f.registre === "chauffeurs").sort((a, b) => nomDeFiche(a).localeCompare(nomDeFiche(b), "fr"));
  const [actifs, partis] = [tous.filter((f) => !statutDe(f)?.clos), tous.filter((f) => statutDe(f)?.clos)];
  return (
    <>
      <h1>Chauffeurs et livreurs</h1>
      {peutCreer(registreDe("chauffeurs")!, e.role) && (
        <a className="bouton large" href="#chauffeurs-nouveau.chauffeurs">
          Nouveau chauffeur
        </a>
      )}
      {actifs.length === 0 && <p className="doux">Ajoutez ici chaque personne qui conduit, vous compris.</p>}
      <Rangee fiches={actifs} etat={etat} />
      {partis.length > 0 && (
        <details>
          <summary>Ne travaillent plus ici ({partis.length})</summary>
          <Rangee fiches={partis} etat={etat} />
        </details>
      )}
      <a href="#bilan">Bilan du mois par chauffeur</a>
    </>
  );
}

const Rangee = ({ fiches, etat }: { fiches: Fiche[]; etat: Etat }) =>
  fiches.length > 0 && (
    <ul className="liste">
      {fiches.map((c) => {
        const trajets = duJour(c, etat);
        const maintenant = etat.fiches.find((f) => enChemin(f) && chauffeurDe(f) === c.id);
        const permis = alerteDe(c, aujourdhui());
        return (
          <li key={c.id}>
            <div className="tete">
              <div className="pousse">
                <a href={adresseDe(c)}>{nomDeFiche(c)}</a>
                <p className="doux">
                  {[texte(c.valeurs.vehicule), texte(c.valeurs.zone), !c.valeurs.conducteur && "externe"].filter(Boolean).join(", ")}
                </p>
                <p className="doux">
                  {trajets.length === 0 ? "Aucun trajet aujourd’hui" : `${pluriel(trajets.length, "trajet")} aujourd’hui`}
                  {especesDe(trajets) > 0 && `, ${formaterF(especesDe(trajets))} en espèces`}
                </p>
              </div>
              <div className="serre droite">
                {maintenant ? <span className="etat">{statutDe(maintenant)!.nom}</span> : <EtatFiche f={c} />}
                {permis !== null && <span className="etat attente">Permis : {texteAlerte(permis).toLowerCase()}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );

export function FicheChauffeur({ etat, f }: { etat: Etat; f: Fiche }) {
  const trajets = duJour(f, etat);
  const reste = trajets.reduce((s, x) => s + aEncaisser(x), 0);
  return (
    <UneFiche etat={etat} f={f} deja={["nom"]}>
      <Joindre nom={nomDeFiche(f)} telephone={texte(f.valeurs.telephone)} />
      <section className="pile">
        <h2>Aujourd’hui</h2>
        {trajets.length > 0 && (
          <ul className="somme carte">
            <li>
              Espèces à remettre <b>{formaterF(especesDe(trajets))}</b>
            </li>
            <li>
              Reste à encaisser <b>{formaterF(reste)}</b>
            </li>
          </ul>
        )}
        <ListeTrajets fiches={trajets} etat={etat} vide="Aucun trajet aujourd’hui." />
      </section>
    </UneFiche>
  );
}

const EXTERNE = "externe";
/** Une personne du personnel ne se ressaisit pas ; un chauffeur externe s'ajoute ici, sans fiche de personnel. */
export function FormulaireChauffeur({ etat, cle, connues = {}, fiche }: PropsFormulaire) {
  const e = etat.entreprise!;
  const r = registreDe(cle)!;
  const [v, definir] = useState<Valeurs>(() => ({ ...valeursDeDepart(r.champs, e, fiche?.valeurs ?? connues) }));
  const deja = new Set(etat.fiches.filter((f) => f.registre === cle && f.id !== fiche?.id).map((f) => lien(f.valeurs.conducteur)?.id));
  const personnel = collegues(e).filter((c) => !deja.has(c.id));
  const [qui, definirQui] = useState(lien(v.conducteur)?.id ?? (fiche || personnel.length === 0 ? EXTERNE : ""));
  const { enCours, erreur, lancer } = useAction();
  if (!fiche && !peutCreer(r, e.role)) return <PasOuvert />;
  const saisir = (champ: string) => (
    <Saisie
      key={champ}
      champ={r.champs.find((c) => c.cle === champ)!}
      valeur={v[champ] ?? null}
      valeurs={v}
      etat={etat}
      changer={(x) => definir((avant) => ({ ...avant, [champ]: x }))}
    />
  );
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        void lancer(async () => {
          const c = personnel.find((x) => x.id === qui);
          const valeurs = rangerValeurs(r.champs, {
            ...v,
            conducteur: c ? { id: c.id, nom: c.nom } : qui === lien(v.conducteur)?.id ? v.conducteur! : null,
            nom: c?.nom ?? v.nom ?? "",
          });
          const ficheId = fiche?.id ?? nouvelId();
          await noterTout(fiche ? operationsModifier(fiche, valeurs) : [operationCreer(e, cle, ficheId, valeurs)]);
          location.hash = adresseDe({ id: ficheId, registre: cle });
        });
      }}
    >
      <h1>{fiche ? `Modifier : ${nomDeFiche(fiche)}` : r.nouveau}</h1>
      <label className="champ">
        Qui conduit ?
        <select value={qui} required onChange={(x) => definirQui(x.target.value)}>
          <option value="">Choisir</option>
          {personnel.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}, {c.poste}
            </option>
          ))}
          <option value={EXTERNE}>Une personne hors du personnel</option>
        </select>
      </label>
      {qui === EXTERNE ? (
        <>
          <Champ
            titre="Nom"
            required
            maxLength={120}
            value={texte(v.nom)}
            onChange={(x) => definir((avant) => ({ ...avant, nom: x.target.value }))}
          />
          <p className="doux">
            Cette personne reçoit ses courses par WhatsApp.
            {e.role === "proprietaire" && (
              <>
                {" "}
                Pour lui ouvrir l’application, <a href="#personnel">ajoutez-la d’abord au personnel</a>.
              </>
            )}
          </p>
        </>
      ) : (
        qui && <p className="doux">Avec un accès Employé, cette personne voit ses courses sur son téléphone.</p>
      )}
      {["telephone", "activite", "categorie", "vehicule", "zone", "permis", "permis_fin"].map(saisir)}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <a className="retour" href={fiche ? adresseDe(fiche) : "#chauffeurs"}>Annuler</a>
    </form>
  );
}
