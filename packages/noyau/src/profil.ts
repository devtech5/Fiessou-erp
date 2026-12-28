import { z } from "zod";

import type { Role } from "./droits.ts";
import type { LicenceActivite } from "./licence.ts";
import { schemaCouleur, schemaLogo, type Marque } from "./marque.ts";
import type { Personne } from "./personnel.ts";
import type { AppareilEnAttente, Niveau } from "./securite.ts";

export const METIERS = {
  boutique: "Boutique, magasin",
  mobile: "Point mobile money",
  restaurant: "Maquis, restaurant",
  hotel: "Hôtel, résidence",
  medical: "Matériel médical",
  transport: "Transport, VTC",
  construction: "Construction, BTP",
  communication: "Communication, marketing",
  distribution: "Distribution, négoce",
  bureau: "Bureau, services",
} as const;
export type Metier = keyof typeof METIERS;

export const TAILLES = {
  solo: { nom: "Solo", question: "Nous sommes 1 à 3", detail: "L’écran le plus simple" },
  equipe: { nom: "Équipe", question: "Nous sommes 4 à 10", detail: "Des vendeurs, un compte pour chacun" },
  entreprise: { nom: "Entreprise", question: "Nous sommes plus de 10", detail: "Des services, des responsables, des validations" },
} as const;
export type Taille = keyof typeof TAILLES;

/** Que faire quand une caisse a vendu toute sa part du stock ? */
export const DEPASSEMENTS = ["bloquer", "avertir"] as const;
export type Depassement = (typeof DEPASSEMENTS)[number];

const identite = {
  nom: z.string().trim().min(1).max(120),
  metier: z.enum(Object.keys(METIERS) as [Metier, ...Metier[]]),
  taille: z.enum(Object.keys(TAILLES) as [Taille, ...Taille[]]),
};
export const schemaNouvelleEntreprise = z.object(identite);

const coordonnee = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable();
/** Seuls les réglages envoyés changent. */
export const schemaReglages = z
  .object({
    ...identite,
    depassement: z.enum(DEPASSEMENTS),
    guichet: z.boolean(),
    telephone: coordonnee(40),
    adresse: coordonnee(160),
    slogan: coordonnee(80),
    couleur: schemaCouleur,
    accent: schemaCouleur,
    logo: schemaLogo,
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, "Aucun réglage");
export type Reglages = z.input<typeof schemaReglages>;

export interface Entreprise {
  id: string;
  nom: string;
  metier: Metier;
  taille: Taille;
  depassement: Depassement;
  /** Une boutique qui fait aussi du mobile money. Absent sur un appareil pas encore synchronisé. */
  guichet?: boolean;
  /** Imprimés sur le ticket. */
  telephone: string | null;
  adresse: string | null;
  marque: Marque;
  /** Le rôle, dans cette activité, de la personne connectée. */
  role: Role;
  /** La fiche de la personne connectée, si elle fait partie du personnel de cette activité. */
  moi: Collegue | null;
  /** Qui travaille ici. Vide pour qui n'a pas à le savoir. */
  equipe: Collegue[];
  /** À qui l'on peut écrire : les personnes qui ont un accès. */
  annuaire?: Contact[];
  /** Les demandes de devis reçues par l'annuaire, encore sans réponse. */
  devisEnAttente?: number;
  /** Absente là où tout est ouvert : la démonstration. */
  licence?: LicenceActivite;
}

/** Une personne à qui écrire : son nom et son poste, rien d'autre. */
export interface Contact {
  cle: string;
  nom: string;
  poste: string;
}

/** Ce que les collègues voient d'une fiche : ni numéro, ni salaire. */
export interface Collegue {
  id: string;
  nom: string;
  poste: string;
  service: string | null;
  /** Une avance ne se demande que là où l'on est payé. */
  payeeIci: boolean;
}

/** Le compte Fiessou : une personne, et toutes ses activités. */
export interface Compte {
  id: string;
  nom: string;
  /** Null pour un employé entré avec son seul numéro. */
  email: string | null;
  emailVerifie: boolean;
  telephone: string | null;
  telephoneVerifie: boolean;
  niveau: Niveau;
  entreprises: Entreprise[];
  /** Vide pour qui n'est propriétaire d'aucune activité. */
  personnel: Personne[];
  /** Les nouveaux téléphones du personnel, à accepter ou à refuser. */
  appareilsEnAttente: AppareilEnAttente[];
  /** Administrateur de Fiessou : il fixe les prix et valide les paiements. */
  admin?: boolean;
}

/** Pour posséder une activité : e-mail et numéro, tous deux vérifiés. */
export const compteVerifie = (c: Pick<Compte, "emailVerifie" | "telephoneVerifie">) => c.emailVerifie && c.telephoneVerifie;
/** Pour entrer : un employé n'a besoin que de son numéro. */
export const peutEntrer = (c: Pick<Compte, "email" | "emailVerifie" | "telephoneVerifie">) =>
  c.telephoneVerifie && (c.emailVerifie || c.email === null);
