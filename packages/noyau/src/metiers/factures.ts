import { z } from "zod";

import { id, jour, libelle, montant, MOYENS, moyen, numero, quantite, quelquun, schemaLigne, texte } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Operation } from "../operations.ts";
import type { Entreprise } from "../profil.ts";
import { BUREAUX } from "./entreprise.ts";
import { completer, type Extension, type Passee } from "./extension.ts";

/**
 * Devis et factures, repris de Maria Suite.
 *
 * Une facture émise ne se réécrit jamais : on l'annule par un avoir, puis on en
 * refait une. Un devis n'engage rien et ne touche ni les comptes ni le stock.
 */

/** Un commerce de comptoir n'en a pas besoin tous les jours : il garde l'écran simple. */
export const avecFactures = (e: Pick<Entreprise, "taille" | "metier">) =>
  e.taille === "entreprise" || BUREAUX.includes(e.metier) || e.metier === "medical" || e.metier === "transport";

/** Le taux normal en Côte d'Ivoire, en points de base. */
export const TVA = 1800;
export const MENTION_FACTURE =
  "Cette facture n’est pas une facture normalisée (FNE). Elle est à certifier sur la plateforme de la Direction générale des impôts.";

export function totaliserPiece(lignes: readonly { prix: number; quantite: number }[], remise: number, tva: number) {
  const brut = lignes.reduce((s, l) => s + l.prix * l.quantite, 0);
  const ht = brut - remise;
  const taxe = Math.round((ht * tva) / 10_000);
  return { brut, ht, taxe, total: ht + taxe };
}

export const corpsFactures = {
  "piece.emise": z
    .object({
      pieceId: id,
      genre: z.enum(["devis", "facture"]),
      numero,
      client: quelquun,
      objet: z.string().trim().max(160).default(""),
      lignes: z.array(schemaLigne).min(1).max(100),
      /** En francs, sur l'ensemble. */
      remise: montant.default(0),
      tva: z.int().min(0).max(3000),
      total: montant.min(1),
      /** Date limite de paiement, ou de validité pour un devis. */
      echeance: jour.nullable().default(null),
      /** Le devis d'où vient la facture. */
      origine: id.nullable().default(null),
      /** La fiche du commercial, pour sa commission. */
      commercial: quelquun.nullable().default(null),
    })
    .refine((p) => totaliserPiece(p.lignes, p.remise, p.tva).total === p.total, "Le total ne correspond pas aux lignes"),
  "piece.repondue": z.object({ pieceId: id, client: quelquun, accord: z.boolean() }),
  "piece.reglee": z.object({ pieceId: id, client: quelquun, numero, montant: montant.min(1), moyen }),
  /** Le bon de livraison. La facture a déjà sorti la marchandise : il prouve seulement sa remise. */
  "piece.livree": z.object({
    pieceId: id,
    client: quelquun,
    numero,
    lignes: z
      .array(z.object({ rang: z.int().min(0).max(99), nom: libelle, quantite }))
      .min(1)
      .max(100),
    receveur: texte,
  }),
  /** L'avoir : il reprend les lignes pour faire revenir la marchandise. */
  "piece.annulee": z.object({
    pieceId: id,
    client: quelquun,
    genre: z.enum(["devis", "facture"]),
    numero,
    total: montant,
    lignes: z.array(schemaLigne).max(100),
    raison: texte,
  }),
} as const;
type Emise = z.output<(typeof corpsFactures)["piece.emise"]>;

const estPiece = (op: { type: string }): op is Extract<Operation, { type: keyof typeof corpsFactures }> => op.type in corpsFactures;

/** Ce qu'il reste à livrer, ligne par ligne. */
export const resteALivrer = (
  lignes: readonly { quantite: number }[],
  livraisons: readonly { lignes: readonly { rang: number; quantite: number }[] }[],
) =>
  lignes.map(
    (l, rang) => l.quantite - livraisons.flatMap((b) => b.lignes).reduce((s, x) => s + (x.rang === rang ? x.quantite : 0), 0),
  );

function refusPiece(op: Operation, passees: readonly Passee[]): string | null {
  if (!estPiece(op)) return null;
  const histoire = (passees as Operation[]).filter(estPiece);
  const de = (pieceId: string) => {
    const suite = histoire.filter((p) => p.corps.pieceId === pieceId);
    return {
      emise: suite.find((p) => p.type === "piece.emise")?.corps as Emise | undefined,
      annulee: suite.some((p) => p.type === "piece.annulee"),
      repondue: suite.some((p) => p.type === "piece.repondue"),
      regle: suite.reduce((s, p) => s + (p.type === "piece.reglee" ? p.corps.montant : 0), 0),
    };
  };
  const p = de(op.corps.pieceId);
  if (op.type === "piece.emise") {
    if (p.emise) return "Cette pièce existe déjà";
    if (!op.corps.origine) return null;
    const devis = de(op.corps.origine);
    if (devis.emise?.genre !== "devis") return "Devis introuvable";
    if (devis.annulee) return "Ce devis est annulé";
    const facturee = histoire.some((x) => x.type === "piece.emise" && x.corps.origine === op.corps.origine && !de(x.corps.pieceId).annulee);
    return facturee ? "Ce devis est déjà facturé" : null;
  }
  if (!p.emise) return "Pièce introuvable";
  if (p.annulee) return "Cette pièce est annulée";
  if (op.type === "piece.annulee") {
    if (p.regle > 0) return "Cette facture a déjà reçu un paiement";
    // Champ par champ : la base du serveur ne garde pas l'ordre des champs.
    const { lignes } = p.emise;
    const memes =
      op.corps.lignes.length === lignes.length &&
      op.corps.lignes.every((l, i) => l.articleId === lignes[i]!.articleId && l.quantite === lignes[i]!.quantite);
    return memes && op.corps.total === p.emise.total && op.corps.genre === p.emise.genre ? null : "L’avoir ne correspond pas à la facture";
  }
  if (op.corps.client.id !== p.emise.client.id) return "Ce n’est pas le client de cette pièce";
  if (op.type === "piece.repondue") {
    if (p.emise.genre !== "devis") return "Seul un devis attend une réponse";
    return p.repondue ? "La réponse est déjà notée" : null;
  }
  if (op.type === "piece.livree") {
    if (p.emise.genre !== "facture") return "Un devis ne se livre pas : faites la facture";
    const livrees = histoire.flatMap((x) => (x.type === "piece.livree" && x.corps.pieceId === op.corps.pieceId ? [x.corps] : []));
    const reste = resteALivrer(p.emise.lignes, [...livrees, op.corps]);
    return op.corps.lignes.some((l) => !p.emise!.lignes[l.rang]) || reste.some((n) => n < 0) ? "La livraison dépasse la facture" : null;
  }
  if (p.emise.genre !== "facture") return "Un devis ne se paie pas : faites la facture";
  return op.corps.montant > p.emise.total - p.regle ? "Le montant dépasse le reste à payer" : null;
}

export const extensionFactures: Extension = {
  tables: {
    piece: `id TEXT PRIMARY KEY, corps TEXT, le INTEGER, accord INTEGER, avoir TEXT, raison TEXT, annulee_le INTEGER`,
    piece_reglement: `id TEXT PRIMARY KEY, piece_id TEXT NOT NULL, montant INTEGER NOT NULL, moyen TEXT NOT NULL, le INTEGER NOT NULL`,
    piece_livraison: `id TEXT PRIMARY KEY, piece_id TEXT NOT NULL, corps TEXT NOT NULL, le INTEGER NOT NULL`,
  },
  async appliquer(base, op) {
    if (!estPiece(op)) return;
    switch (op.type) {
      case "piece.emise":
        return completer(base, "piece", op.corps.pieceId, { corps: JSON.stringify(op.corps), le: op.faiteLe });
      case "piece.repondue":
        return completer(base, "piece", op.corps.pieceId, { accord: op.corps.accord ? 1 : 0 });
      case "piece.annulee":
        return completer(base, "piece", op.corps.pieceId, { avoir: op.corps.numero, raison: op.corps.raison, annulee_le: op.faiteLe });
      case "piece.livree":
        return base.ecrire(`INSERT INTO piece_livraison VALUES (?, ?, ?, ?)`, [op.id, op.corps.pieceId, JSON.stringify(op.corps), op.faiteLe]);
      case "piece.reglee":
        return base.ecrire(`INSERT INTO piece_reglement VALUES (?, ?, ?, ?, ?)`, [
          op.id,
          op.corps.pieceId,
          op.corps.montant,
          MOYENS[op.corps.moyen],
          op.faiteLe,
        ]);
    }
  },
  suite(op) {
    if (!estPiece(op)) return null;
    const { pieceId } = op.corps;
    const origine = op.type === "piece.emise" ? op.corps.origine : null;
    if (!origine) return { prefixe: "piece.", champs: [[["pieceId"], pieceId]] };
    return {
      prefixe: "piece.",
      champs: [
        [["pieceId"], pieceId],
        [["pieceId"], origine],
        [["origine"], origine],
      ],
    };
  },
  controler: (op, _, passees) => refusPiece(op, passees),
  numeroter(op) {
    if (op.type === "piece.emise") return op.corps.genre === "devis" ? ["compteur_devis", "DV"] : ["compteur_facture", "F"];
    if (op.type === "piece.livree") return ["compteur_livraison", "BL"];
    return op.type === "piece.annulee" && op.corps.genre === "facture" ? ["compteur_avoir", "AV"] : null;
  },
};

export interface Piece extends Emise {
  id: string;
  le: number;
  statut: "attente" | "accepte" | "refuse" | "facture" | "due" | "payee" | "annulee";
  /** Numéro de l'avoir. */
  avoir: string | null;
  raison: string | null;
  regle: number;
  reste: number;
  reglements: { montant: number; moyen: string; le: number }[];
  livraisons: { id: string; numero: string | null; receveur: string; le: number; lignes: { rang: number; nom: string; quantite: number }[] }[];
  auteur: string | null;
}

export async function lirePieces(base: Base): Promise<Piece[]> {
  const lignes = await base.lire<{
    id: string;
    corps: string;
    le: number;
    accord: number | null;
    avoir: string | null;
    raison: string | null;
    annuleeLe: number | null;
    auteur: string | null;
  }>(
    `SELECT p.id, p.corps, p.le, p.accord, p.avoir, p.raison, p.annulee_le AS annuleeLe,
            (SELECT auteur FROM operation o WHERE o.type = 'piece.emise' AND json_extract(o.corps, '$.pieceId') = p.id) AS auteur
     FROM piece p WHERE p.corps IS NOT NULL ORDER BY p.le DESC, p.id DESC LIMIT 1000`,
  );
  const reglements = await base.lire<{ pieceId: string; montant: number; moyen: string; le: number }>(
    `SELECT piece_id AS pieceId, montant, moyen, le FROM piece_reglement ORDER BY le, id`,
  );
  const livraisons = (
    await base.lire<{ id: string; pieceId: string; corps: string; le: number }>(
      `SELECT id, piece_id AS pieceId, corps, le FROM piece_livraison ORDER BY le, id`,
    )
  ).map(({ corps, ...l }) => ({ ...(JSON.parse(corps) as z.output<(typeof corpsFactures)["piece.livree"]>), ...l }));
  const corps = new Map(lignes.map((l) => [l.id, JSON.parse(l.corps) as Emise]));
  const facturees = new Set(lignes.filter((l) => l.annuleeLe === null).map((l) => corps.get(l.id)!.origine));
  return lignes.map(({ corps: _, accord, annuleeLe, ...l }) => {
    const p = corps.get(l.id)!;
    const siens = reglements.filter((r) => r.pieceId === l.id);
    const regle = siens.reduce((s, r) => s + r.montant, 0);
    const reste = p.genre === "facture" && annuleeLe === null ? p.total - regle : 0;
    const statut =
      annuleeLe !== null
        ? "annulee"
        : p.genre === "facture"
          ? reste > 0
            ? "due"
            : "payee"
          : facturees.has(l.id)
            ? "facture"
            : accord === null
              ? "attente"
              : accord
                ? "accepte"
                : "refuse";
    return { ...p, ...l, statut, regle, reste, reglements: siens.map(({ pieceId: _p, ...r }) => r), livraisons: livraisons.filter((b) => b.pieceId === l.id) };
  });
}
