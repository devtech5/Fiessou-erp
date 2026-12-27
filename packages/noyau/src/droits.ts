import { concerne } from "./metiers/entreprise.ts";
import type { Qui } from "./metiers/extension.ts";
import { voitMessage } from "./metiers/messagerie.ts";
import { voitFiche } from "./metiers/registres.ts";
import type { TypeOperation } from "./operations.ts";

export type Role = "proprietaire" | "gerant" | "vendeur" | "comptable" | "employe" | "gardien";

/** Ce qu'un propriétaire peut confier à une personne de son personnel. */
export const ACCES = {
  vendeur: { nom: "Vendeur", detail: "Vend, encaisse et suit les crédits. Ne voit ni les dépenses ni les totaux." },
  gerant: { nom: "Gérant", detail: "Fait tout, sauf le personnel et les paramètres. Approuve les bons de caisse et les congés." },
  comptable: { nom: "Comptable", detail: "Fait la paie et les factures, décaisse les bons approuvés, tient les comptes. N’approuve rien." },
  employe: {
    nom: "Employé",
    detail: "Pointe sa présence, demande un congé, un bon de caisse ou une avance. Ne voit que ce qui le concerne.",
  },
  gardien: { nom: "Gardien", detail: "Tient le registre des visiteurs et pointe le personnel. Peut demander un congé ou une avance." },
} as const;
export type Acces = keyof typeof ACCES;

const POUR_SOI: readonly TypeOperation[] = [
  "demande.faite",
  "demande.annulee",
  "presence.notee",
  "conge.demande",
  "conge.annule",
  // Chaque registre dit lui-même qui crée, modifie ou décide.
  "fiche.creee",
  "fiche.modifiee",
  "fiche.statut",
  "fiche.note",
  "fiche.point",
  "fiche.lue",
  "fiche.reglee",
  "fiche.encaissee",
  "fiche.quittee",
  "fiche.photo",
  "fiche.fichier",
  "fiche.retiree",
  "message.groupe",
  "message.envoye",
  "message.lu",
  "message.reponse",
  "message.retire",
];
const VENTE: readonly TypeOperation[] = ["vente", "credit.regle", "client.enregistre", "caisse.ouverte", "caisse.cloturee"];
const FACTURES: readonly TypeOperation[] = ["piece.emise", "piece.repondue", "piece.reglee", "piece.livree"];
const PAIE: readonly TypeOperation[] = ["reglages.paie", "bulletin.etabli", "bulletin.annule", "bulletin.paye", "cotisations.versees"];
// Annuler un plat déjà commandé reste au gérant : c'est là que l'argent se perd.
const RESTAURANT: readonly TypeOperation[] = [
  "commande.bon",
  "bon.etat",
  "commande.deplacee",
  "plat.epuise",
  "reservation.enregistree",
  "reservation.etat",
];
/** L’agent d’un point mobile money. Annuler ou accorder reste au responsable. */
const GUICHET: readonly TypeOperation[] = ["mobile.transaction"];
/** Ce que chacun peut noter. La direction peut tout. */
const PERMIS: Partial<Record<Role, readonly TypeOperation[]>> = {
  vendeur: [...VENTE, ...FACTURES, ...RESTAURANT, ...GUICHET, ...POUR_SOI],
  comptable: [
    ...VENTE,
    ...FACTURES,
    "piece.annulee",
    ...PAIE,
    ...POUR_SOI,
    "depense",
    "demande.payee",
    "avance.retenue",
    "fonds.mouvement",
    "mobile.commission",
    "ecriture.passee",
  ],
  employe: POUR_SOI,
  gardien: [...POUR_SOI, "visite.arrivee", "visite.depart"],
};

/** Le salaire et le contrat de chacun restent au propriétaire, comme sa fiche. */
const INTERDIT: Partial<Record<Role, readonly TypeOperation[]>> = { gerant: ["contrat.enregistre"] };

/** L'écran s'en sert pour cacher, le serveur pour refuser. */
export const peutNoter = (role: Role, type: TypeOperation) => !INTERDIT[role]?.includes(type) && (PERMIS[role]?.includes(type) ?? true);

/** Ces opérations-là ne sont montrées qu'à la direction, à la comptable et à la personne concernée. */
const personnel = (type: string) => /^(demande|avance|visite|presence|conge|contrat|bulletin)\./.test(type);

export const voitTout = (role: Role) => role === "proprietaire" || role === "gerant" || role === "comptable";

/** Ce que l'appareil de cette personne a le droit de recevoir. */
export function peutVoir(qui: Qui, op: { type: string; corps: unknown }): boolean {
  // Une discussion et une archive personnelle restent fermées, même à la direction.
  if (op.type.startsWith("message.")) return voitMessage(qui, op.corps);
  if (op.type.startsWith("fiche.")) return voitFiche(qui, op.corps);
  if (voitTout(qui.role)) return true;
  // Les horaires et la règle des congés servent à tout le monde.
  if (op.type === "reglages.presences") return true;
  if (personnel(op.type)) return (qui.role === "gardien" && /^(visite|presence)\./.test(op.type)) || concerne(op, qui.personneId);
  return (
    qui.role === "vendeur" &&
    !/^(depense$|fonds\.|reglages\.|cotisations\.|mobile\.commission$|article\.cout$|revient\.|caisse\.|ecriture\.)/.test(op.type)
  );
}
