import { useState } from "react";

import {
  aEncaisser,
  bilan,
  bilanTransport,
  enChemin,
  estTrajet,
  formaterF,
  gestesPossibles,
  libelleMois,
  modulesPour,
  moisDe,
  moisVoisin,
  statutDe,
  type Etat,
  type Fiche,
} from "@fiessou/noyau";

import { ListeModules } from "../../ecrans/Modules.tsx";
import type { PropsEcran } from "../../outils.tsx";
import { AccueilEmploye, Bonjour, resumesEntreprise } from "../entreprise/Accueil.tsx";
import { aujourdhui, peutDecider, Periode, pluriel } from "../entreprise/commun.tsx";
import { acteur, adresseDe, Encaisser, EtatFiche, Gestes } from "../entreprise/Registre.tsx";
import { LigneTrajet, ListeTrajets, moment, monChauffeur, parHeure, texte } from "./commun.tsx";

const Modules = ({ etat, sauf = [] }: { etat: Etat; sauf?: string[] }) => (
  <section className="pile petit-ecran">
    <ListeModules modules={modulesPour(etat.entreprise!).filter((m) => !sauf.includes(m.cle))} resume={resumesEntreprise(etat)} />
  </section>
);

/** Le régulateur voit d'abord ce qui n'a pas de chauffeur, puis ce qui roule. */
export function AccueilTransport({ etat, vue }: PropsEcran) {
  const e = etat.entreprise!;
  const jour = aujourdhui();
  const trajets = etat.fiches.filter(estTrajet).sort(parHeure);
  const ouverts = trajets.filter((f) => !statutDe(f)?.clos);
  const aAffecter = ouverts.filter((f) => !f.valeurs.chauffeur);
  const roulent = ouverts.filter(enChemin);
  const suite = ouverts.filter((f) => !enChemin(f) && f.valeurs.chauffeur && texte(f.valeurs.date) <= jour);
  const dus = etat.fiches.filter((f) => statutDe(f)?.clos === "bien" && aEncaisser(f) > 0);
  const louees = etat.fiches.filter((f) => f.registre === "locations" && f.statut === "en_cours");
  const enRetard = louees.filter((f) => `${f.valeurs.fin}` < jour);
  const bons = etat.bureau?.demandes.filter((d) => peutDecider(e, d)).length ?? 0;
  const chauffeurs = etat.fiches.some((f) => f.registre === "chauffeurs");
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      {!chauffeurs && (
        <p className="message">
          Commencez par vos chauffeurs, puis vos prix. <a href="#chauffeurs-nouveau.chauffeurs">Ajouter un chauffeur</a>{" "}
          <a href="#tarifs">Saisir les tarifs</a>
        </p>
      )}
      {bons > 0 && (
        <p className="message">
          <a href="#demandes">{pluriel(bons, "bon")} de caisse à approuver</a>
        </p>
      )}
      <section className="caisse">
        <span>{e.role === "vendeur" ? "Recette de ma caisse" : "Recette du jour"}</span>
        <b>{formaterF(bilan(etat.jour.ecritures).encaisse)}</b>
        <a href="#bilan">Bilan du mois</a>
      </section>
      <nav className="gros" aria-label="Accès rapide">
        <a href="#courses-nouveau.courses">Nouvelle course</a>
        <a href="#livraisons-nouveau.livraisons">Nouvelle livraison</a>
        <a className="large" href="#locations-nouveau.locations">
          Nouvelle location
        </a>
      </nav>
      <nav className="nombres" aria-label="En bref">
        <a href="#courses" className={aAffecter.length > 0 ? "attend" : ""}>
          <b>{aAffecter.length}</b>
          <span className="doux">à affecter</span>
        </a>
        <a href="#chauffeurs">
          <b>{roulent.length}</b>
          <span className="doux">en chemin</span>
        </a>
        <a href="#locations" className={enRetard.length > 0 ? "attend" : ""}>
          <b>{louees.length}</b>
          <span className="doux">{enRetard.length > 0 ? `loués, ${enRetard.length} en retard` : "véhicules loués"}</span>
        </a>
        <a href="#courses">
          <b>{formaterF(dus.reduce((s, f) => s + aEncaisser(f), 0))}</b>
          <span className="doux">à encaisser</span>
        </a>
      </nav>
      <Section titre="À affecter" fiches={aAffecter} etat={etat} />
      <Section titre="En chemin" fiches={roulent} etat={etat} />
      <Section titre="Suite de la journée" fiches={suite} etat={etat} />
      {ouverts.length === 0 && <p className="doux">Aucun trajet prévu aujourd’hui.</p>}
      <Modules etat={etat} />
    </>
  );
}
const Section = ({ titre, fiches, etat }: { titre: string; fiches: Fiche[]; etat: Etat }) =>
  fiches.length > 0 && (
    <section className="pile">
      <h2>
        {titre} ({fiches.length})
      </h2>
      <ListeTrajets fiches={fiches.slice(0, 12)} etat={etat} />
    </section>
  );

/** Le chauffeur voit une seule chose à faire à la fois : son trajet du moment. */
export function AccueilChauffeur({ etat, vue }: PropsEcran) {
  const e = etat.entreprise!;
  const moi = monChauffeur(etat);
  const trajets = etat.fiches.filter(estTrajet).sort(parHeure);
  // Un employé qui ne conduit pas garde l'accueil commun.
  if (!moi && trajets.length === 0 && etat.bureau) return <AccueilEmploye etat={etat} vue={vue} />;
  const jour = aujourdhui();
  const ouverts = trajets.filter((f) => !statutDe(f)?.clos);
  const actuel = ouverts.find(enChemin) ?? ouverts[0];
  const autres = ouverts.filter((f) => f !== actuel);
  const faits = trajets.filter((f) => statutDe(f)?.clos === "bien" && f.valeurs.date === jour);
  const especes = trajets
    .flatMap((f) => f.encaissements)
    .filter((x) => x.moyen === "especes" && new Date(x.le).toDateString() === new Date().toDateString())
    .reduce((s, x) => s + x.montant, 0);
  const aRegler = faits.filter((f) => aEncaisser(f) > 0);
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      {actuel ? (
        <section className="carte pile">
          <div className="entre">
            <h2>
              {enChemin(actuel) ? "Maintenant" : "Prochain trajet"}, {moment(actuel)}
            </h2>
            <EtatFiche f={actuel} />
          </div>
          <ul className="liste">
            <LigneTrajet f={actuel} etat={etat} />
          </ul>
          <Gestes etat={etat} f={actuel} />
          <Encaisser etat={etat} f={actuel} />
          <a className="bouton creux" href={adresseDe(actuel)}>
            Adresses, contacts et photos
          </a>
        </section>
      ) : (
        <p className="doux">Aucun trajet pour vous en ce moment. Le prochain s’affichera ici.</p>
      )}
      <Section titre="Ensuite" fiches={autres} etat={etat} />
      <Section titre="Terminé, à encaisser" fiches={aRegler} etat={etat} />
      <section className="nombres">
        <a href="#courses">
          <b>{faits.length}</b>
          <span className="doux">{faits.length > 1 ? "trajets faits" : "trajet fait"} aujourd’hui</span>
        </a>
        <a href="#livraisons">
          <b>{formaterF(especes)}</b>
          <span className="doux">espèces à remettre</span>
        </a>
      </section>
      {moi && gestesPossibles(moi, acteur(e)).length > 0 && (
        <section className="pile">
          <h2>Ma disponibilité</h2>
          <p className="etats">
            <EtatFiche f={moi} />
          </p>
          <Gestes etat={etat} f={moi} />
        </section>
      )}
      {etat.bureau && (
        <a className="bouton creux" href="#demandes-nouvelle">
          Demander un bon de caisse
        </a>
      )}
      <Modules etat={etat} />
    </>
  );
}

export function Bilan({ etat }: PropsEcran) {
  const ceMois = moisDe(aujourdhui());
  const [mois, definir] = useState(ceMois);
  const b = bilanTransport(mois, etat.fiches);
  const reste = b.montant - b.encaisse;
  return (
    <>
      <h1>Bilan du mois</h1>
      <Periode
        titre={libelleMois(mois)}
        avant={() => definir(moisVoisin(mois, -1))}
        apres={mois < ceMois ? () => definir(moisVoisin(mois, 1)) : null}
      />
      <ul className="somme carte">
        <li>
          Chiffre d’affaires <b>{formaterF(b.montant)}</b>
        </li>
        <li>
          Encaissé <b>{formaterF(b.encaisse)}</b>
        </li>
        <li className="total">
          Reste à encaisser <b>{formaterF(reste)}</b>
        </li>
      </ul>
      <Tableau
        titre="Par activité"
        colonnes={["Activité", "Faites ou prévues", "Annulées", "Montant"]}
        lignes={b.parActivite.map((l) => [l.nom, l.nombre, l.annulees, formaterF(l.montant)])}
      />
      <Tableau
        titre="Par chauffeur"
        colonnes={["Chauffeur", "Trajets", "Encaissé", "Montant"]}
        lignes={b.parChauffeur.map((l) => [l.nom, l.nombre, formaterF(l.encaisse), formaterF(l.montant)])}
      />
      <Tableau
        titre="Par catégorie de véhicule"
        colonnes={["Catégorie", "Trajets", "Montant"]}
        lignes={b.parCategorie.map((l) => [l.nom, l.nombre, formaterF(l.montant)])}
      />
    </>
  );
}
const Tableau = ({ titre, colonnes, lignes }: { titre: string; colonnes: string[]; lignes: (string | number)[][] }) =>
  lignes.length > 0 && (
    <section className="serre">
      <h2>{titre}</h2>
      <div className="defile">
        <table className="tableau">
          <thead>
            <tr>
              {colonnes.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l[0]}>
                {l.map((x, i) => (
                  <td key={i}>{x}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
