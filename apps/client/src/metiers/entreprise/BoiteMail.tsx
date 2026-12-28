import { useState } from "react";

import { modulesPour } from "@fiessou/noyau";

import type { PropsEcran } from "../../outils.tsx";
import { Exige, PasOuvert } from "./commun.tsx";

/** Des messages inventés : ils montrent l'écran, aucune boîte n'est encore reliée. */
const APERCU = [
  {
    de: "Résidence Les Manguiers",
    objet: "Date de la pose",
    heure: "09:12",
    texte: "Bonjour,\n\nPouvez-vous confirmer le passage de vos techniciens jeudi matin ?\n\nCordialement,\nLe syndic",
  },
  {
    de: "Froid Équipement",
    objet: "Votre facture de décembre",
    heure: "08:40",
    texte: "Bonjour,\n\nVeuillez trouver ci-joint la facture de votre dernière commande. Le règlement est attendu sous 30 jours.",
  },
  {
    de: "Papeterie du Plateau",
    objet: "Commande prête",
    heure: "Hier",
    texte: "Bonjour,\n\nVos fournitures sont prêtes. Vous pouvez les retirer aux heures d’ouverture.",
  },
];

export function BoiteMail({ etat }: PropsEcran) {
  const e = etat.entreprise!;
  const [ouvert, ouvrir] = useState<number | null>(null);
  if (!modulesPour(e).some((m) => m.cle === "boite_mail")) return <PasOuvert />;
  const mail = ouvert === null ? null : APERCU[ouvert]!;
  return (
    <>
      <h1>Boîte mail</h1>
      <Exige entreprise={e} module="boite_mail" />
      <p>
        <span className="etat attente">Aperçu</span> Ces messages sont des exemples : aucune boîte n’est encore reliée.
      </p>
      {mail ? (
        <article className="carte pile">
          <div className="serre">
            <h2>{mail.objet}</h2>
            <p className="doux">
              {mail.de}, {mail.heure}
            </p>
          </div>
          <p className="texte-long">{mail.texte}</p>
          <button className="retour" onClick={() => ouvrir(null)}>
            Retour aux messages
          </button>
        </article>
      ) : (
        <ul className="liste">
          {APERCU.map((m, i) => (
            <li key={m.objet}>
              <button className="ligne-message" onClick={() => ouvrir(i)}>
                <b>{m.de}</b>
                <span className="doux">{m.heure}</span>
                <span>{m.objet}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
