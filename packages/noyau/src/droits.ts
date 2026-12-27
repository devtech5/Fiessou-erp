import { concerne, type Qui } from "./metiers/entreprise.ts";
import type { TypeOperation } from "./operations.ts";

export type Role = "proprietaire" | "gerant" | "vendeur" | "comptable" | "employe" | "gardien";

/** Ce qu'un propriétaire peut confier à une personne de son personnel. */
export const ACCES = {
  vendeur: { nom: "Vendeur", detail: "Vend, encaisse et suit les crédits. Ne voit ni les dépenses ni les totaux." },
  gerant: { nom: "Gérant", detail: "Fait tout, sauf le personnel et les paramètres. Valide les demandes d’argent des autres." },
  comptable: { nom: "Comptable", detail: "Paie les demandes validées, tient la caisse et les comptes. Ne valide rien." },
  employe: { nom: "Employé", detail: "Demande de l’argent ou une avance. Ne voit que ses propres demandes." },
  gardien: { nom: "Gardien", detail: "Note les visiteurs qui entrent et sortent. Peut aussi demander une avance." },
} as const;
export type Acces = keyof typeof ACCES;

const POUR_SOI: readonly TypeOperation[] = ["demande.faite", "demande.annulee"];
const VENTE: readonly TypeOperation[] = ["vente", "credit.regle", "client.enregistre"];
// Annuler un plat déjà commandé reste au gérant : c'est là que l'argent se perd.
const RESTAURANT: readonly TypeOperation[] = [
  "commande.bon",
  "bon.etat",
  "commande.deplacee",
  "plat.epuise",
  "reservation.enregistree",
  "reservation.etat",
];
/** Ce que chacun peut noter. La direction peut tout. */
const PERMIS: Partial<Record<Role, readonly TypeOperation[]>> = {
  vendeur: [...VENTE, ...RESTAURANT, ...POUR_SOI],
  comptable: [...VENTE, ...POUR_SOI, "depense", "demande.payee", "avance.retenue", "fonds.mouvement"],
  employe: POUR_SOI,
  gardien: [...POUR_SOI, "visite.arrivee", "visite.depart"],
};

/** L'écran s'en sert pour cacher, le serveur pour refuser. */
export const peutNoter = (role: Role, type: TypeOperation) => PERMIS[role]?.includes(type) ?? true;

/** Ces opérations-là ne sont montrées qu'à la direction, à la comptable et à la personne concernée. */
const personnel = (type: string) => /^(demande|avance|visite)\./.test(type);

export const voitTout = (role: Role) => role === "proprietaire" || role === "gerant" || role === "comptable";

/** Ce que l'appareil de cette personne a le droit de recevoir. */
export function peutVoir(qui: Qui, op: { type: string; corps: unknown }): boolean {
  if (voitTout(qui.role)) return true;
  if (personnel(op.type)) return (qui.role === "gardien" && op.type.startsWith("visite.")) || concerne(op, qui.personneId);
  return qui.role === "vendeur" && op.type !== "depense" && op.type !== "fonds.mouvement";
}
