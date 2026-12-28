import { useState } from "react";

import {
  calculerCommission,
  formaterF,
  libelleMois,
  moisDe,
  moisVoisin,
  nomDeFiche,
  nouvelId,
  type Etat,
  type Fiche,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Periode } from "../entreprise/commun.tsx";
import { ecranRegistre } from "../entreprise/Registre.tsx";

const Registre = ecranRegistre("commercial");
const titreDe = (mois: string) => libelleMois(mois).replace(/^./, (x) => x.toUpperCase());

/** Les commerciaux et leurs commissions restent des registres ; le calcul du mois s'y ajoute. */
export function Commercial(props: PropsEcran) {
  if (props.argument === "calcul") return <CalculDuMois etat={props.etat} />;
  const liste = props.argument === "commercial" || props.argument?.startsWith("liste");
  return (
    <>
      <Registre {...props} />
      {liste && props.etat.fiches.some((f) => f.registre === "commerciaux") && (
        <a className="bouton creux large" href="#commercial-calcul">
          Calculer les commissions du mois
        </a>
      )}
    </>
  );
}

function CalculDuMois({ etat }: { etat: Etat }) {
  const [mois, definirMois] = useState(moisDe(aujourdhui()));
  const commerciaux = etat.fiches.filter((f) => f.registre === "commerciaux");
  return (
    <>
      <h1>Commissions du mois</h1>
      <Periode
        titre={libelleMois(mois)}
        avant={() => definirMois(moisVoisin(mois, -1))}
        apres={mois < moisDe(aujourdhui()) ? () => definirMois(moisVoisin(mois, 1)) : null}
      />
      {commerciaux.map((c) => (
        <UnCommercial key={`${c.id} ${mois}`} etat={etat} commercial={c} mois={mois} />
      ))}
      <p className="doux">
        Le calcul porte sur les factures où ce commercial est indiqué, hors TVA. Une facture annulée par un avoir n’est pas comptée.
      </p>
      <a className="retour" href="#commercial">Retour aux commerciaux</a>
    </>
  );
}

function UnCommercial({ etat, commercial, mois }: { etat: Etat; commercial: Fiche; mois: string }) {
  const { enCours, erreur, lancer } = useAction();
  const { ca, taux, commission, atteint, factures } = calculerCommission(commercial, etat.pieces, mois);
  const deja = etat.fiches.find(
    (f) =>
      f.registre === "commissions" &&
      f.statut !== "annulee" &&
      f.valeurs.mois === titreDe(mois) &&
      (f.valeurs.commercial as { id: string } | null)?.id === commercial.id,
  );
  const objectif = Number(commercial.valeurs.objectif ?? 0);
  const nom = nomDeFiche(commercial);
  const creer = () =>
    void lancer(async () => {
      const moi = etat.entreprise!.moi;
      const ficheId = nouvelId();
      await noter("fiche.creee", {
        registre: "commissions",
        ficheId,
        pour: moi ? [moi.id] : [],
        par: moi && { id: moi.id, nom: moi.nom },
        valeurs: { commercial: { id: commercial.id, nom }, mois: titreDe(mois), ca, taux, commission },
      });
      location.hash = `commercial-${ficheId}`;
    });
  return (
    <section className="carte pile">
      <h2>{nom}</h2>
      <ul className="somme">
        <li>
          {commercial.valeurs.base === "facture" ? "Facturé HT" : "Encaissé HT"} <b>{formaterF(ca)}</b>
        </li>
        {objectif > 0 && (
          <li>
            Objectif de {formaterF(objectif)} <b>{atteint ? "Atteint" : `${Math.floor((100 * ca) / objectif)} %`}</b>
          </li>
        )}
        <li>
          Taux <b>{(taux / 100).toLocaleString("fr-FR")} %</b>
        </li>
        <li className="total">
          Commission <b>{formaterF(commission)}</b>
        </li>
      </ul>
      {factures.length > 0 && (
        <details>
          <summary>Voir le détail ({factures.length})</summary>
          <ul className="liste">
            {factures.map((f) => (
              <li key={f.id}>
                <div className="pousse">
                  <a href={`#piece-${f.id}`}>{f.numero ?? "Facture"}</a>
                  <p className="doux">{f.client}</p>
                </div>
                <b>{formaterF(f.montant)}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Erreur texte={erreur} />
      {deja ? (
        <a href={`#commercial-${deja.id}`}>Commission déjà établie, la voir</a>
      ) : taux === 0 ? (
        <p>
          Indiquez son taux sur <a href={`#commercial-modifier.${commercial.id}`}>sa fiche</a>.
        </p>
      ) : (
        commission > 0 && (
          <button className="bouton" disabled={enCours} onClick={creer}>
            Établir la commission
          </button>
        )
      )}
    </section>
  );
}
