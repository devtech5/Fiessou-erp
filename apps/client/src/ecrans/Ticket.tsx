import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { formaterF, MENTION_TICKET, reglement, texteTicket, type Entreprise, type Ticket } from "@fiessou/noyau";

import { lireTicket } from "../magasin.ts";
import { lireLogo } from "../marque.ts";

/** Imprime ou envoie le ticket d'une vente, même sans Internet. */
export function BoutonsTicket({ id, entreprise }: { id: string; entreprise: Entreprise }) {
  const [ticket, definirTicket] = useState<Ticket | null>(null);
  const [copie, definirCopie] = useState(false);
  useEffect(() => {
    let present = true;
    void lireTicket(id).then((t) => present && definirTicket(t));
    return () => void (present = false);
  }, [id]);
  if (!ticket) return null;

  const envoyer = async () => {
    const text = texteTicket(ticket, entreprise);
    // Sur téléphone, le menu de partage propose WhatsApp et les SMS.
    if (navigator.share) return navigator.share({ text }).catch(() => undefined);
    await navigator.clipboard.writeText(text);
    definirCopie(true);
  };
  return (
    <>
      {ticket.numero && <p className="doux">Ticket {ticket.numero}</p>}
      <div className="rang">
        <button className="bouton creux pousse" onClick={() => print()}>
          Imprimer le ticket
        </button>
        <button className="bouton creux pousse" onClick={() => void envoyer()}>
          {"share" in navigator ? "Envoyer le ticket" : "Copier le ticket"}
        </button>
      </div>
      {copie && <p role="status">Le ticket est copié. Collez-le dans un message.</p>}
      {createPortal(
        <Papier {...ticket} titre={ticket.numero && `Ticket ${ticket.numero}`} entreprise={entreprise} paiement={reglement(ticket)} />,
        document.body,
      )}
    </>
  );
}

/** Le haut de tout papier imprimé : ticket, addition, bon de caisse. */
export function EnTete({ entreprise }: { entreprise: Entreprise }) {
  const logo = lireLogo(entreprise);
  return (
    <header>
      {logo && <img src={logo} alt="" />}
      <strong>{entreprise.nom}</strong>
      {entreprise.marque?.slogan && <p>{entreprise.marque.slogan}</p>}
      {entreprise.adresse && <p>{entreprise.adresse}</p>}
      {entreprise.telephone && <p>{entreprise.telephone}</p>}
    </header>
  );
}

/** Invisible à l'écran : seule l'impression le montre, à la largeur du rouleau. */
export function Papier({
  titre,
  entreprise,
  lignes,
  total,
  faiteLe,
  paiement,
}: Pick<Ticket, "lignes" | "total" | "faiteLe"> & {
  titre: string | null;
  entreprise: Entreprise;
  /** Absent sur une addition, pas encore payée. */
  paiement?: string;
}) {
  return (
    <section className="papier" aria-hidden="true">
      <EnTete entreprise={entreprise} />
      <p>
        {titre && (
          <>
            {titre}
            <br />
          </>
        )}
        {new Date(faiteLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
      </p>
      <table>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={i}>
              <td>
                {l.quantite} × {l.nom}
              </td>
              <td>{formaterF(l.prix * l.quantite)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Total</th>
            <th>{formaterF(total)}</th>
          </tr>
        </tfoot>
      </table>
      {paiement && <p>{paiement}</p>}
      <footer>
        <p>{paiement ? "Merci et à bientôt" : "Merci"}</p>
        <small>
          {MENTION_TICKET}
          <br />
          Propulsé par Fiessou
        </small>
      </footer>
    </section>
  );
}
