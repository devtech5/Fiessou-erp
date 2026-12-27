import { formaterF } from "./argent.ts";
import { MOYENS, type Ligne, type Moyen } from "./operations.ts";
import type { Entreprise } from "./profil.ts";

export interface Ticket {
  numero: string | null;
  faiteLe: number;
  lignes: Ligne[];
  total: number;
  client: { id: string; nom: string } | null;
  paiement: { genre: "comptant"; moyen: Moyen } | { genre: "credit" };
}

/** Caisse puis compteur : deux caisses coupées d'Internet ne donnent jamais le même numéro. */
export const numeroTicket = (caisse: number, compteur: number) => `${String(caisse).padStart(2, "0")}-${String(compteur).padStart(6, "0")}`;

export const reglement = (t: Ticket) => (t.paiement.genre === "credit" ? `À crédit, ${t.client?.nom}` : MOYENS[t.paiement.moyen]);

/** Le ticket de Fiessou n'est pas certifié par la DGI : il doit le dire clairement. */
export const MENTION_TICKET = "Ticket de caisse, ne remplace pas la facture ou le reçu normalisé.";

/** Le ticket en texte simple, pour l'envoyer par message. */
export function texteTicket(t: Ticket, e: Pick<Entreprise, "nom" | "telephone" | "adresse">): string {
  const date = new Date(t.faiteLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  return [
    e.nom,
    e.adresse,
    e.telephone,
    "",
    t.numero ? `Ticket ${t.numero}` : "Ticket",
    date,
    "",
    ...t.lignes.map((l) => `${l.quantite} × ${l.nom} : ${formaterF(l.prix * l.quantite)}`),
    "",
    `Total : ${formaterF(t.total)}`,
    reglement(t),
    "",
    MENTION_TICKET,
  ]
    .filter((l) => l !== null)
    .join("\n");
}
