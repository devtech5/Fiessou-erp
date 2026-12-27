import { useState } from "react";

import { formaterF, nouvelId, reservationProche } from "@fiessou/noyau";

import { Erreur, grouper, useAction, type PropsEcran } from "../../outils.tsx";
import { remplirExemple } from "./exemple.ts";
import { ETATS, etatTable, hauteurSalle, Onglets, sallesDe, TableVue, type EtatTable } from "./TableVue.tsx";
import { useRythmeCuisine } from "./rythme.ts";

export function Salle({ etat }: PropsEcran) {
  const { tables, lignes, plats, reservations } = etat.restaurant!;
  const salles = sallesDe(tables);
  const [choisie, definirSalle] = useState(salles[0] ?? "");
  const salle = salles.includes(choisie) ? choisie : (salles[0] ?? "");
  const gestion = etat.entreprise!.role !== "vendeur";
  useRythmeCuisine();
  if (tables.length === 0) return <Depart gestion={gestion} vide={plats.length === 0} />;

  const ici = tables.filter((t) => t.salle === salle);
  const de = (id: string) => lignes.filter((l) => l.tableId === id);
  const reservee = (id: string) => reservationProche(id, reservations, Date.now());
  const hauteur = hauteurSalle(ici);
  const emporter = grouper(
    lignes.filter((l) => !l.tableId),
    (l) => l.commandeId,
  );
  const compte = (e: EtatTable) => tables.filter((t) => etatTable(de(t.id), reservee(t.id)) === e).length;
  return (
    <>
      <div className="entre">
        <h1>La salle</h1>
        {gestion && <a href="#plan">Modifier le plan</a>}
      </div>
      <ul className="legende">
        {(Object.keys(ETATS) as EtatTable[]).map((e) => (
          <li key={e} className={e}>
            {ETATS[e]} : {compte(e)}
          </li>
        ))}
      </ul>
      <Onglets noms={salles} actif={salle} choisir={definirSalle} titre="Salles" />
      <div className="salle" style={{ aspectRatio: `1000 / ${hauteur}` }}>
        {ici.map((t) => (
          <TableVue
            key={t.id}
            table={t}
            lignes={de(t.id)}
            reservation={reservee(t.id)}
            hauteur={hauteur}
            onClick={() => (location.hash = `table-${t.id}`)}
          />
        ))}
      </div>
      <section className="pile">
        <h2>À emporter</h2>
        {emporter.length > 0 && (
          <ul className="liste">
            {emporter.map(([id, ls]) => (
              <li key={id}>
                <div className="pousse">
                  {ls[0]!.client}
                  <p className="doux">{ETATS[etatTable(ls)]}</p>
                </div>
                <b>{formaterF(ls.filter((l) => !l.soldee).reduce((s, l) => s + l.prix * l.quantite, 0))}</b>
                <a className="bouton creux" href={`#emporter-${id}`}>
                  Ouvrir
                </a>
              </li>
            ))}
          </ul>
        )}
        <a className="bouton creux large" href={`#emporter-${nouvelId()}`}>
          Nouvelle commande à emporter
        </a>
      </section>
    </>
  );
}

function Depart({ gestion, vide }: { gestion: boolean; vide: boolean }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <>
      <div className="serre">
        <h1>Votre salle, table par table</h1>
        <p>
          {gestion
            ? "Répondez à quelques questions et le plan se dessine tout seul."
            : "Le plan n’est pas encore dessiné. Demandez au gérant de le faire."}
        </p>
      </div>
      {gestion && (
        <>
          <a className="bouton large" href="#plan">
            Dessiner ma salle
          </a>
          {vide && (
            <button className="bouton creux large" disabled={enCours} onClick={() => void lancer(remplirExemple)}>
              {enCours ? "Un instant…" : "Essayer avec un restaurant d’exemple"}
            </button>
          )}
          <Erreur texte={erreur} />
        </>
      )}
    </>
  );
}
