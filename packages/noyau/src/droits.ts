import type { TypeOperation } from "./operations.ts";

export type Role = "proprietaire" | "gerant" | "vendeur";

/** Ce qu'un propriétaire peut confier à une personne de son personnel. */
export const ACCES = {
  vendeur: { nom: "Vendeur", detail: "Vend, encaisse et suit les crédits. Ne voit ni les dépenses ni les totaux." },
  gerant: { nom: "Gérant", detail: "Fait tout, sauf le personnel et les paramètres." },
} as const;
export type Acces = keyof typeof ACCES;

const VENDEUR: readonly TypeOperation[] = ["vente", "credit.regle", "client.enregistre"];

/** L'écran s'en sert pour cacher, le serveur pour refuser. */
export const peutNoter = (role: Role, type: TypeOperation) => role !== "vendeur" || VENDEUR.includes(type);
/** Ce qu'un vendeur ne reçoit jamais sur son appareil. */
export const peutVoir = (role: Role, type: string) => role !== "vendeur" || type !== "depense";
