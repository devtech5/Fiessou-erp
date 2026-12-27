import { z } from "zod";

import type { Personne } from "./personnel.ts";

export const METIERS = {
  boutique: "Boutique, magasin",
  restaurant: "Maquis, restaurant",
  hotel: "Hôtel, résidence",
  medical: "Matériel médical",
  transport: "Transport, VTC",
  bureau: "Bureau, services",
} as const;
export type Metier = keyof typeof METIERS;

export const TAILLES = {
  solo: { nom: "Solo", question: "Je suis seul", detail: "Une personne, l’écran le plus simple" },
  equipe: { nom: "Équipe", question: "Nous sommes 2 à 10", detail: "Des vendeurs, un compte pour chacun" },
  entreprise: { nom: "Entreprise", question: "Plus de 10", detail: "Des services, des responsables, des validations" },
} as const;
export type Taille = keyof typeof TAILLES;

/** Que faire quand une caisse a vendu toute sa part du stock ? */
export const DEPASSEMENTS = ["bloquer", "avertir"] as const;
export type Depassement = (typeof DEPASSEMENTS)[number];

export const schemaNouvelleEntreprise = z.object({
  nom: z.string().trim().min(1).max(120),
  metier: z.enum(Object.keys(METIERS) as [Metier, ...Metier[]]),
  taille: z.enum(Object.keys(TAILLES) as [Taille, ...Taille[]]),
});

const coordonnee = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable();
/** Seuls les réglages envoyés changent. */
export const schemaReglages = z
  .object({ depassement: z.enum(DEPASSEMENTS), telephone: coordonnee(40), adresse: coordonnee(160) })
  .partial()
  .refine((r) => Object.keys(r).length > 0, "Aucun réglage");
export type Reglages = z.input<typeof schemaReglages>;

export interface Entreprise {
  id: string;
  nom: string;
  metier: Metier;
  taille: Taille;
  depassement: Depassement;
  /** Imprimés sur le ticket. */
  telephone: string | null;
  adresse: string | null;
}

/** Le compte Fiessou : une personne, et toutes ses activités. */
export interface Compte {
  id: string;
  nom: string;
  email: string;
  emailVerifie: boolean;
  telephone: string | null;
  telephoneVerifie: boolean;
  entreprises: Entreprise[];
  /** Vide pour qui n'est propriétaire d'aucune activité. */
  personnel: Personne[];
}

/** L'e-mail et le numéro sont tous deux obligatoires et vérifiés. */
export const compteVerifie = (c: Pick<Compte, "emailVerifie" | "telephoneVerifie">) => c.emailVerifie && c.telephoneVerifie;
