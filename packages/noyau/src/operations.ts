import { z } from "zod";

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
const id = z.uuid();
const montant = z.int().min(0).max(1_000_000_000_000);
const quantite = z.int().min(1).max(1_000_000);
const libelle = z.string().trim().min(1).max(160);

export const MOYENS = {
  especes: "Espèces",
  wave: "Wave",
  orange: "Orange Money",
  mtn: "MTN MoMo",
  moov: "Moov Money",
} as const;
export type Moyen = keyof typeof MOYENS;
const moyen = z.enum(Object.keys(MOYENS) as [Moyen, ...Moyen[]]);

/** Le nom est recopié : un ticket reste lisible même si la fiche change. */
const quelquun = z.object({ id, nom: libelle });

export const schemaLigne = z.object({
  /** Absent quand le vendeur a tapé un prix sans choisir d'article. */
  articleId: id.nullable(),
  nom: libelle,
  prix: montant,
  quantite,
});
export type Ligne = z.infer<typeof schemaLigne>;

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
    motif: z.enum(["entree", "comptage", "perte"]),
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
} as const;

export type TypeOperation = keyof typeof corps;
/** Ce que l'écran fournit : les champs qui ont une valeur par défaut sont facultatifs. */
export type Corps<T extends TypeOperation> = z.input<(typeof corps)[T]>;

const entete = { id, faiteLe: z.int().min(0) };
export const schemaOperation = z.discriminatedUnion("type", [
  z.object({ ...entete, type: z.literal("article.enregistre"), corps: corps["article.enregistre"] }),
  z.object({ ...entete, type: z.literal("stock.mouvement"), corps: corps["stock.mouvement"] }),
  z.object({ ...entete, type: z.literal("client.enregistre"), corps: corps["client.enregistre"] }),
  z.object({ ...entete, type: z.literal("vente"), corps: corps.vente }),
  z.object({ ...entete, type: z.literal("depense"), corps: corps.depense }),
  z.object({ ...entete, type: z.literal("credit.regle"), corps: corps["credit.regle"] }),
]);
export type Operation = z.infer<typeof schemaOperation>;

/** Effet d'une opération sur le stock, article par article. */
export function effetsStock(op: Operation): { articleId: string; ecart: number; suivi: boolean }[] {
  if (op.type === "stock.mouvement") return [{ articleId: op.corps.articleId, ecart: op.corps.ecart, suivi: true }];
  if (op.type !== "vente") return [];
  return op.corps.lignes.flatMap((l) => (l.articleId ? [{ articleId: l.articleId, ecart: -l.quantite, suivi: false }] : []));
}
