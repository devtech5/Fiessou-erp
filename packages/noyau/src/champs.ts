import { z } from "zod";

/** Les champs communs à toutes les opérations, y compris celles des métiers. */
export const id = z.uuid();
export const montant = z.int().min(0).max(1_000_000_000_000);
export const quantite = z.int().min(1).max(1_000_000);
export const libelle = z.string().trim().min(1).max(160);

export const MOYENS = {
  especes: "Espèces",
  wave: "Wave",
  orange: "Orange Money",
  mtn: "MTN MoMo",
  moov: "Moov Money",
  banque: "Banque, chèque",
} as const;
export type Moyen = keyof typeof MOYENS;
/** Au comptoir, on ne propose pas la banque. */
export const MOYENS_COMPTOIR = (Object.keys(MOYENS) as Moyen[]).filter((m) => m !== "banque");
export const moyen = z.enum(Object.keys(MOYENS) as [Moyen, ...Moyen[]]);

/** Le nom est recopié : un ticket reste lisible même si la fiche change. */
export const quelquun = z.object({ id, nom: libelle });

export const schemaLigne = z.object({
  /** Absent quand le vendeur a tapé un prix sans choisir d'article. */
  articleId: id.nullable(),
  nom: libelle,
  prix: montant,
  quantite,
});
export type Ligne = z.infer<typeof schemaLigne>;

/** Un jour civil, sans heure ni fuseau : « 2026-12-27 ». */
export const jour = z.iso.date();
export const mois = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure au format 08:00");
export const texte = z.string().trim().max(300).default("");
export const numero = z.string().max(24).nullable().default(null);
