import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { formaterF, MENTION_TICKET, reglement, texteTicket, type Entreprise, type Ticket } from "@fiessou/noyau";

import { lireTicket } from "../magasin.ts";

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
      {createPortal(<Papier ticket={ticket} entreprise={entreprise} />, document.body)}
    </>
  );
}

/** Invisible à l'écran : seule l'impression le montre, à la largeur du rouleau. */
function Papier({ ticket, entreprise }: { ticket: Ticket; entreprise: Entreprise }) {
  return (
    <section className="papier" aria-hidden="true">
      <header>
        <strong>{entreprise.nom}</strong>
        {entreprise.adresse && <p>{entreprise.adresse}</p>}
        {entreprise.telephone && <p>{entreprise.telephone}</p>}
      </header>
      <p>
        {ticket.numero && (
          <>
            Ticket {ticket.numero}
            <br />
          </>
        )}
        {new Date(ticket.faiteLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
      </p>
      <table>
        <tbody>
          {ticket.lignes.map((l, i) => (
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
            <th>{formaterF(ticket.total)}</th>
          </tr>
        </tfoot>
      </table>
      <p>{reglement(ticket)}</p>
      <footer>
        <p>Merci et à bientôt</p>
        <small>{MENTION_TICKET}</small>
      </footer>
    </section>
  );
}
