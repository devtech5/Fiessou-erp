import { z } from "zod";

import { id, libelle, montant, moyen, quelquun, schemaLigne, type Ligne } from "./champs.ts";
import { corpsCloture } from "./metiers/cloture.ts";
import { corpsComptabilite } from "./metiers/comptabilite.ts";
import { corpsEntreprise } from "./metiers/entreprise.ts";
import { corpsFactures } from "./metiers/factures.ts";
import { corpsMessagerie } from "./metiers/messagerie.ts";
import { corpsMobile } from "./metiers/mobile.ts";
import { corpsPaie } from "./metiers/paie.ts";
import { corpsPresences } from "./metiers/presences.ts";
import { corpsRegistres } from "./metiers/registres.ts";
import { corpsRestaurant } from "./metiers/restaurant.ts";
import { corpsRevient } from "./metiers/revient.ts";
import { corpsStock } from "./metiers/stock.ts";
import { schemaTelephone } from "./telephone.ts";

/**
 * Un champ ajouté plus tard porte toujours une valeur par défaut : les anciennes
 * opérations restent lisibles, et le journal ne se réécrit jamais.
 *
 * Le journal des opérations est la seule vérité. Le stock, la caisse et les
 * crédits en sont déduits : aucune caisse n'écrase le chiffre d'une autre.
 *
 * Une opération ne se modifie jamais. Son identifiant vient de l'appareil :
 * envoyée deux fois, elle ne compte qu'une fois.
 */
export const totalLignes = (lignes: readonly Ligne[]) => lignes.reduce((somme, l) => somme + l.prix * l.quantite, 0);

const corps = {
  /**
   * Chaque pointure est un article, avec son propre stock. `modele` réunit
   * celles d'une même chaussure pour l'affichage.
   */
  "article.enregistre": z.object({
    articleId: id,
    nom: libelle,
    prix: montant,
    retire: z.boolean(),
    modele: z
      .object({ id, variante: z.string().trim().min(1).max(20) })
      .nullable()
      .default(null),
  }),
  /** Un écart, jamais une valeur : deux comptages hors ligne s'additionnent sans se perdre. */
  "stock.mouvement": z.object({
    articleId: id,
    ecart: z.int().min(-1_000_000).max(1_000_000),
    motif: z.enum(["entree", "comptage", "perte", "retour"]),
  }),
  "client.enregistre": z.object({
    clientId: id,
    nom: libelle,
    telephone: schemaTelephone.nullable(),
    retire: z.boolean(),
  }),
  vente: z
    .object({
      lignes: z.array(schemaLigne).min(1).max(200),
      total: montant,
      /** Donné par la caisse au moment de la vente, même sans réseau. */
      numero: z.string().max(20).nullable().default(null),
      client: quelquun.nullable().default(null),
      /** Lignes de commande soldées par cette vente (une table, plus tard une chambre). */
      regle: z.array(id).max(200).default([]),
      paiement: z.discriminatedUnion("genre", [
        z.object({ genre: z.literal("comptant"), moyen }),
        z.object({ genre: z.literal("credit") }),
      ]),
    })
    .refine((v) => totalLignes(v.lignes) === v.total, "Le total ne correspond pas aux lignes")
    .refine((v) => v.paiement.genre !== "credit" || v.client, "Une vente à crédit demande un client"),
  depense: z.object({
    montant: montant.min(1),
    motif: libelle,
    moyen: moyen.default("especes"),
    /** Rempli quand on paie quelqu'un du personnel. */
    personne: quelquun.nullable().default(null),
  }),
  "credit.regle": z.object({ client: quelquun, montant: montant.min(1), moyen }),
  /** Ce qu'un client devait déjà avant Fiessou : une créance, pas une vente. */
  "credit.repris": z.object({ client: quelquun, montant: montant.min(1) }),
  // Chaque métier apporte ses propres opérations.
  ...corpsEntreprise,
  ...corpsPresences,
  ...corpsPaie,
  ...corpsFactures,
  ...corpsRegistres,
  ...corpsMessagerie,
  ...corpsRestaurant,
  ...corpsMobile,
  ...corpsStock,
  ...corpsCloture,
  ...corpsRevient,
  ...corpsComptabilite,
} as const;

export type TypeOperation = keyof typeof corps;
/** Ce que l'écran fournit : les champs qui ont une valeur par défaut sont facultatifs. */
export type Corps<T extends TypeOperation> = z.input<(typeof corps)[T]>;

const entete = { id, faiteLe: z.int().min(0) };
export type Operation = {
  [T in TypeOperation]: { id: string; faiteLe: number; type: T; corps: z.output<(typeof corps)[T]> };
}[TypeOperation];
export const schemaOperation = z.discriminatedUnion(
  "type",
  Object.entries(corps).map(([type, c]) => z.object({ ...entete, type: z.literal(type), corps: c })) as never,
) as unknown as z.ZodType<Operation>;

/** Effet d'une opération sur le stock, article par article. */
export function effetsStock(op: Operation): { articleId: string; ecart: number; suivi: boolean }[] {
  if (op.type === "stock.mouvement") return [{ articleId: op.corps.articleId, ecart: op.corps.ecart, suivi: true }];
  if (op.type === "lot.recu") return [{ articleId: op.corps.articleId, ecart: op.corps.quantite, suivi: true }];
  if (op.type === "lot.sorti") return [{ articleId: op.corps.articleId, ecart: -op.corps.quantite, suivi: true }];
  // Une facture sort la marchandise, son annulation la fait revenir.
  if (op.type === "piece.annulee")
    return op.corps.lignes.flatMap((l) => (l.articleId ? [{ articleId: l.articleId, ecart: l.quantite, suivi: false }] : []));
  if (op.type !== "vente" && !(op.type === "piece.emise" && op.corps.genre === "facture")) return [];
  return op.corps.lignes.flatMap((l) => (l.articleId ? [{ articleId: l.articleId, ecart: -l.quantite, suivi: false }] : []));
}
