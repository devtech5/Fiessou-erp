import { useState } from "react";

import { billetsPour, formaterF, MOYENS, MOYENS_COMPTOIR, totalLignes, type Corps, type Ligne } from "@fiessou/noyau";

import { Icone } from "../icones.tsx";
import { noter } from "../magasin.ts";
import { Coche, Feuille } from "../mouvement.tsx";
import { Erreur, useAction, type PropsEcran } from "../outils.tsx";
import { ChoixClient } from "./Clients.tsx";
import { BoutonsTicket } from "./Ticket.tsx";

type Paiement = Corps<"vente">["paiement"];
type Acheteur = { id: string; nom: string };

/** Du total au ticket : le choix monte sur la vente en cours, puis le ticket prend toute la place. Le même pour la boutique, le restaurant et les métiers à venir. */
export function Encaisser({
  etat,
  lignes,
  regle = [],
  dejaServi = false,
  retour,
  texteRetour,
  payee,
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
  /** Le paiement est noté : l'écran de derrière peut s'effacer. */
  payee: () => void;
  suite: () => void;
  texteSuite: string;
}) {
  const [credit, definirCredit] = useState(false);
  const [refus, definirRefus] = useState<{ message: string; paiement: Paiement; client: Acheteur | null } | null>(null);
  const [finie, definirFinie] = useState<{ id: string; total: number; especes: boolean; lignes: Ligne[] } | null>(null);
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
      definirFinie({ id, total, especes: paiement.genre === "comptant" && paiement.moyen === "especes", lignes });
      payee();
    });

  if (finie) return <Finie {...finie} etat={etat} suite={suite} texteSuite={texteSuite} />;
  return (
    <Feuille titre="Mode de règlement" fermer={retour}>
      <div className="serre">
        <h1>{credit ? "Vente à crédit : quel client ?" : "Mode de règlement"}</h1>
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
        <div className="moyens">
          {MOYENS_COMPTOIR.map((m) => (
            <button
              key={m}
              disabled={enCours}
              onClick={() => void payer({ genre: "comptant", moyen: m })}
            >
              <span className="pastille-icone">
                <Icone nom={m === "especes" ? "billet" : "telephone"} />
              </span>
              {MOYENS[m]}
            </button>
          ))}
          <button onClick={() => definirCredit(true)}>
            <span className="pastille-icone">
              <Icone nom="liste" />
            </span>
            À crédit
          </button>
        </div>
      )}
      <button className="lien" onClick={retour}>
        {texteRetour}
      </button>
    </Feuille>
  );
}

function Finie({
  id,
  etat,
  total,
  lignes,
  especes,
  suite,
  texteSuite,
}: {
  id: string;
  etat: PropsEcran["etat"];
  total: number;
  lignes: Ligne[];
  especes: boolean;
  suite: () => void;
  texteSuite: string;
}) {
  const [donne, definirDonne] = useState<number | null>(null);
  return (
    <>
      <section className="fini">
        <Coche />
        <h1 role="status">Vente enregistrée</h1>
        <div className="fente">
          <div className="recu">
            <b>{etat.entreprise!.nom}</b>
            {lignes.slice(0, 6).map((l, i) => (
              <p key={i}>
                <span>
                  {l.quantite} × {l.nom}
                </span>
                <span>{formaterF(l.prix * l.quantite)}</span>
              </p>
            ))}
            {lignes.length > 6 && <p>et {lignes.length - 6} autres lignes</p>}
            <p className="somme-recu">
              <span>Total</span>
              <span>{formaterF(total)}</span>
            </p>
          </div>
        </div>
      </section>
      {especes && (
        <section className="pile">
          <h2>{donne === null ? "Montant reçu" : `Monnaie à rendre : ${formaterF(donne - total)}`}</h2>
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
      <a className="lien" href="#">Retour à l’accueil</a>
    </>
  );
}
