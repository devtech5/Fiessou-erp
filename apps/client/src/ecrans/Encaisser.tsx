import { useState } from "react";

import { billetsPour, formaterF, MOYENS, totalLignes, type Corps, type Ligne, type Moyen } from "@fiessou/noyau";

import { noter } from "../magasin.ts";
import { Erreur, useAction, type PropsEcran } from "../outils.tsx";
import { ChoixClient } from "./Clients.tsx";
import { BoutonsTicket } from "./Ticket.tsx";

type Paiement = Corps<"vente">["paiement"];
type Acheteur = { id: string; nom: string };

/** Du total au ticket : le même écran pour la boutique, le restaurant et les métiers à venir. */
export function Encaisser({
  etat,
  lignes,
  regle = [],
  dejaServi = false,
  retour,
  texteRetour,
  suite,
  texteSuite,
}: {
  etat: PropsEcran["etat"];
  lignes: Ligne[];
  /** Lignes de commande soldées par ce paiement. */
  regle?: string[];
  /** Déjà consommé : le stock ne peut plus bloquer le paiement. */
  dejaServi?: boolean;
  retour: () => void;
  texteRetour: string;
  suite: () => void;
  texteSuite: string;
}) {
  const [credit, definirCredit] = useState(false);
  const [refus, definirRefus] = useState<{ message: string; paiement: Paiement; client: Acheteur | null } | null>(null);
  const [finie, definirFinie] = useState<{ id: string; total: number; especes: boolean } | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const total = totalLignes(lignes);

  const payer = (paiement: Paiement, forcer = dejaServi, client: Acheteur | null = null) =>
    lancer(async () => {
      let id: string;
      try {
        id = await noter("vente", { lignes, total, paiement, client, regle }, { forcer });
      } catch (e) {
        if ((e as Error).name !== "StockInsuffisant") throw e;
        definirRefus({ message: (e as Error).message, paiement, client });
        return;
      }
      // Le total est gardé : une commande soldée disparaît de la table derrière cet écran.
      definirFinie({ id, total, especes: paiement.genre === "comptant" && paiement.moyen === "especes" });
    });

  if (finie) return <Finie {...finie} etat={etat} suite={suite} texteSuite={texteSuite} />;
  return (
    <>
      <div className="serre">
        <h1>{credit ? "Qui vous doit cet argent ?" : "Comment le client paie ?"}</h1>
        <p className="total">{formaterF(total)}</p>
      </div>
      {refus && (
        <div className="message" role="alert">
          <p>{refus.message}</p>
          {etat.entreprise?.depassement === "avertir" && (
            <button className="bouton creux" disabled={enCours} onClick={() => void payer(refus.paiement, true, refus.client)}>
              Vendre quand même
            </button>
          )}
        </div>
      )}
      <Erreur texte={erreur} />
      {credit ? (
        <ChoixClient clients={etat.clients} occupe={enCours} choisir={(client) => void payer({ genre: "credit" }, dejaServi, client)} />
      ) : (
        <div className="choix">
          {(Object.keys(MOYENS) as Moyen[]).map((m) => (
            <button
              key={m}
              className={m === "especes" ? "plein" : ""}
              disabled={enCours}
              onClick={() => void payer({ genre: "comptant", moyen: m })}
            >
              {MOYENS[m]}
            </button>
          ))}
          <button onClick={() => definirCredit(true)}>À crédit</button>
        </div>
      )}
      <button className="lien" onClick={retour}>
        {texteRetour}
      </button>
    </>
  );
}

function Finie({
  id,
  etat,
  total,
  especes,
  suite,
  texteSuite,
}: {
  id: string;
  etat: PropsEcran["etat"];
  total: number;
  especes: boolean;
  suite: () => void;
  texteSuite: string;
}) {
  const [donne, definirDonne] = useState<number | null>(null);
  return (
    <>
      <div className="message bien" role="status">
        <h1>Vente notée</h1>
        <p>{formaterF(total)}</p>
      </div>
      {especes && (
        <section className="pile">
          <h2>{donne === null ? "Le client donne combien ?" : `À rendre : ${formaterF(donne - total)}`}</h2>
          <div className="choix">
            {billetsPour(total).map((b) => (
              <button key={b} aria-pressed={donne === b} onClick={() => definirDonne(b)}>
                {formaterF(b)}
              </button>
            ))}
          </div>
        </section>
      )}
      <button className="bouton large" onClick={suite}>
        {texteSuite}
      </button>
      <BoutonsTicket id={id} entreprise={etat.entreprise!} />
      <a href="#">Retour à l’accueil</a>
    </>
  );
}
