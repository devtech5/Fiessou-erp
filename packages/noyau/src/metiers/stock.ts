import { z } from "zod";

import { ajouterJours, jourDe } from "../calendrier.ts";
import { id, jour, libelle, montant, quantite, texte } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Operation } from "../operations.ts";
import type { Entreprise } from "../profil.ts";
import { ecrireFiche, MAJ, type Extension, type Passee } from "./extension.ts";

/**
 * Ce qu'un négoce ajoute au stock commun, repris de Holy Suite : la fiche
 * détaillée d'un article, ses lots avec leur date de péremption, et ses dépôts.
 *
 * Le stock total reste celui du journal. Les lots et les dépôts disent
 * seulement de quoi il est fait et où il se trouve.
 */

export const MOTIFS_SORTIE = {
  perime: "Périmé",
  casse: "Casse",
  perte: "Perte ou vol",
  don: "Don",
  echantillon: "Échantillon",
  retour: "Retour au fournisseur",
  autre: "Autre",
} as const;
export type MotifSortie = keyof typeof MOTIFS_SORTIE;

const court = z.string().trim().max(60).default("");
export const corpsStock = {
  /** Un article peut avoir une fiche détaillée ou s'en passer : un petit commerce ne la voit pas. */
  "article.detaille": z.object({
    articleId: id,
    reference: court,
    codeBarres: court,
    categorie: court,
    marque: court,
    unite: court,
    /** En dessous de ce stock, l'article est à racheter. */
    seuil: z.int().min(0).max(1_000_000).nullable().default(null),
    caracteristiques: z.string().trim().max(2000).default(""),
  }),
  /** Le coût de revient d'une unité. Un vendeur ne le reçoit jamais. */
  "article.cout": z.object({ articleId: id, cout: montant }),
  "lot.recu": z.object({
    lotId: id,
    articleId: id,
    nom: libelle,
    numero: z.string().trim().min(1).max(60),
    /** Null : cet article ne périme pas. */
    peremption: jour.nullable().default(null),
    quantite,
    fournisseur: court,
  }),
  "lot.sorti": z.object({
    lotId: id,
    articleId: id,
    nom: libelle,
    quantite,
    motif: z.enum(Object.keys(MOTIFS_SORTIE) as [MotifSortie, ...MotifSortie[]]),
    note: texte,
  }),
  /** Null : le magasin principal, d'où partent les ventes. */
  "depot.transfert": z
    .object({ articleId: id, nom: libelle, quantite, de: id.nullable(), vers: id.nullable(), note: texte })
    .refine((t) => t.de !== t.vers, "Choisissez deux endroits différents"),
} as const;

/** Lots et péremptions : le médical à toute taille, la distribution dès l'équipe, les autres commerces en Entreprise. */
export const avecLots = (e: Pick<Entreprise, "taille" | "metier">) =>
  e.metier === "medical" || (e.metier === "distribution" && e.taille !== "solo") || (e.metier === "boutique" && e.taille === "entreprise");
/** Le négoce complet : dépôts, prix de revient, comptes détaillés des clients. */
export const avecNegoce = (e: Pick<Entreprise, "taille" | "metier">) =>
  e.taille === "entreprise" || (e.taille === "equipe" && ["medical", "distribution"].includes(e.metier));

type DuStock = Extract<Operation, { type: keyof typeof corpsStock }>;
const estStock = (op: { type: string }): op is DuStock => op.type in corpsStock;

export const extensionStock: Extension = {
  tables: {
    article_detail: `article_id TEXT PRIMARY KEY, reference TEXT NOT NULL, code_barres TEXT NOT NULL, categorie TEXT NOT NULL,
      marque TEXT NOT NULL, unite TEXT NOT NULL, seuil INTEGER, caracteristiques TEXT NOT NULL, ${MAJ}`,
    article_cout: `article_id TEXT PRIMARY KEY, cout INTEGER NOT NULL, ${MAJ}`,
    lot: `id TEXT PRIMARY KEY, article_id TEXT NOT NULL, article TEXT NOT NULL, numero TEXT NOT NULL, peremption TEXT,
      recu INTEGER NOT NULL, fournisseur TEXT NOT NULL, le INTEGER NOT NULL`,
    /** Chaque effet sur le stock, écrit par le dépôt : les lots se répartissent en le relisant dans l'ordre. */
    mouvement_stock: `op_id TEXT NOT NULL, article_id TEXT NOT NULL, ecart INTEGER NOT NULL, le INTEGER NOT NULL, lot_id TEXT,
      piece_id TEXT, libelle TEXT NOT NULL, client TEXT`,
    transfert: `id TEXT PRIMARY KEY, article_id TEXT NOT NULL, nom TEXT NOT NULL, quantite INTEGER NOT NULL, de TEXT, vers TEXT,
      note TEXT NOT NULL, le INTEGER NOT NULL`,
  },
  async appliquer(base, op) {
    if (!estStock(op)) return;
    switch (op.type) {
      case "article.detaille": {
        const { articleId, codeBarres, ...d } = op.corps;
        return ecrireFiche(base, "article_detail", ["article_id"], op, { article_id: articleId, code_barres: codeBarres, ...d });
      }
      case "article.cout":
        return ecrireFiche(base, "article_cout", ["article_id"], op, { article_id: op.corps.articleId, cout: op.corps.cout });
      case "lot.recu": {
        const c = op.corps;
        return base.ecrire(`INSERT OR REPLACE INTO lot VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
          c.lotId,
          c.articleId,
          c.nom,
          c.numero,
          c.peremption,
          c.quantite,
          c.fournisseur,
          op.faiteLe,
        ]);
      }
      case "depot.transfert": {
        const c = op.corps;
        return base.ecrire(`INSERT INTO transfert VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
          op.id,
          c.articleId,
          c.nom,
          c.quantite,
          c.de,
          c.vers,
          c.note,
          op.faiteLe,
        ]);
      }
    }
  },
  suite(op) {
    if (op.type === "lot.recu" || op.type === "lot.sorti") return { prefixe: "lot.", champs: [[["lotId"], op.corps.lotId]] };
    if (op.type === "depot.transfert") return { prefixe: "depot.", champs: [[["articleId"], op.corps.articleId]] };
    return null;
  },
  controler(op, _, passees) {
    if (op.type === "lot.recu") return passees.some((p) => p.type === "lot.recu") ? "Ce lot est déjà enregistré" : null;
    if (op.type === "lot.sorti") {
      const siennes = passees as Operation[];
      const recu = siennes.find((p) => p.type === "lot.recu");
      if (recu?.type !== "lot.recu" || recu.corps.articleId !== op.corps.articleId) return "Lot introuvable";
      const sorti = siennes.reduce((s, p) => s + (p.type === "lot.sorti" ? p.corps.quantite : 0), 0);
      return op.corps.quantite > recu.corps.quantite - sorti ? "La quantité dépasse ce que ce lot contenait" : null;
    }
    if (op.type === "depot.transfert" && op.corps.de) {
      const reste = resteAuDepot(op.corps.de, passees);
      return op.corps.quantite > reste ? `Ce dépôt n’en contient que ${Math.max(0, reste)}` : null;
    }
    return null;
  },
};

const resteAuDepot = (depotId: string, passees: readonly Passee[]) =>
  (passees as Operation[]).reduce(
    (s, p) =>
      p.type === "depot.transfert" ? s + (p.corps.vers === depotId ? p.corps.quantite : 0) - (p.corps.de === depotId ? p.corps.quantite : 0) : s,
    0,
  );

export interface Mouvement {
  articleId: string;
  ecart: number;
  le: number;
  lotId: string | null;
  pieceId: string | null;
  libelle: string;
  client: string | null;
}
export interface LotRecu {
  id: string;
  articleId: string;
  article: string;
  numero: string;
  peremption: string | null;
  recu: number;
  fournisseur: string;
  le: number;
}
export interface SortieLot {
  libelle: string;
  client: string | null;
  quantite: number;
  le: number;
}
export interface Lot extends LotRecu {
  reste: number;
  sorties: SortieLot[];
}

/** Le premier périmé sort en premier. Sans date, un lot passe après ceux qui en ont une. */
export const ordreFefo = (a: Pick<LotRecu, "peremption" | "le">, b: Pick<LotRecu, "peremption" | "le">) =>
  (a.peremption ?? "9999").localeCompare(b.peremption ?? "9999") || a.le - b.le;

/**
 * Rejoue les mouvements d'un article et dit ce qu'il reste dans chaque lot.
 *
 * Personne ne choisit de lot au comptoir : la règle suppose que le lot qui
 * périme le premier est vendu le premier, et qu'un lot périmé ne se vend pas.
 * Ce qui était en stock avant le premier lot part d'abord. Un avoir rend la
 * marchandise aux lots d'où elle venait. La somme des lots et du reste sans
 * lot vaut toujours le stock.
 */
export function repartirLots(
  recus: readonly LotRecu[],
  mouvements: readonly Mouvement[],
): { lots: Lot[]; sansLot: number } {
  const lots = new Map<string, Lot>();
  const parId = new Map(recus.map((l) => [l.id, l]));
  /** Ce que chaque pièce a pris, lot par lot, pour savoir où rendre. */
  const prises = new Map<string, { lot: Lot; quantite: number; sortie: SortieLot }[]>();
  let sansLot = 0;
  const prendre = (lot: Lot, n: number, m: Mouvement) => {
    lot.reste -= n;
    const sortie = { libelle: m.libelle, client: m.client, quantite: n, le: m.le };
    lot.sorties.push(sortie);
    if (m.pieceId) prises.set(m.pieceId, [...(prises.get(m.pieceId) ?? []), { lot, quantite: n, sortie }]);
  };
  for (const m of mouvements) {
    if (m.ecart > 0) {
      const recu = m.lotId ? parId.get(m.lotId) : undefined;
      if (recu) {
        const lot: Lot = { ...recu, reste: m.ecart, sorties: [] };
        lots.set(lot.id, lot);
        // Vendu avant d'être saisi à la réception : c'est ce lot-là qui est parti.
        if (sansLot < 0) {
          const n = Math.min(-sansLot, lot.reste);
          prendre(lot, n, { ...m, pieceId: null, libelle: "Vendu avant la réception", client: null });
          sansLot += n;
        }
        continue;
      }
      let rendu = m.ecart;
      for (const p of (m.pieceId && prises.get(m.pieceId)) || []) {
        const n = Math.min(rendu, p.quantite);
        p.lot.reste += n;
        p.quantite -= n;
        p.sortie.quantite -= n;
        rendu -= n;
      }
      sansLot += rendu;
      continue;
    }
    let reste = -m.ecart;
    const choisi = m.lotId ? lots.get(m.lotId) : undefined;
    if (choisi) {
      const n = Math.min(reste, choisi.reste);
      if (n > 0) prendre(choisi, n, m);
      reste -= n;
    }
    const libre = Math.min(reste, Math.max(0, sansLot));
    sansLot -= libre;
    reste -= libre;
    const jour = jourDe(m.le);
    const pleins = [...lots.values()].filter((l) => l.reste > 0).sort(ordreFefo);
    const bons = pleins.filter((l) => l.peremption === null || l.peremption >= jour);
    for (const lot of [...bons, ...pleins.filter((l) => !bons.includes(l))]) {
      if (reste === 0) break;
      const n = Math.min(reste, lot.reste);
      prendre(lot, n, m);
      reste -= n;
    }
    sansLot -= reste;
  }
  for (const l of lots.values()) l.sorties = l.sorties.filter((s) => s.quantite > 0);
  return { lots: [...lots.values()].sort(ordreFefo), sansLot };
}

export type Peremption = "perime" | "critique" | "proche" | "bon";
/** Les seuils de Holy Suite : 30 jours pour agir, 90 pour prévoir. */
export function niveauPeremption(peremption: string | null, aujourdhui: string): Peremption {
  if (!peremption) return "bon";
  if (peremption < aujourdhui) return "perime";
  if (peremption <= ajouterJours(aujourdhui, 30)) return "critique";
  return peremption <= ajouterJours(aujourdhui, 90) ? "proche" : "bon";
}

/** Le coût moyen après une entrée. Un stock nul ou négatif ne pèse rien. */
export function coutMoyen(stock: number, cout: number | null, entree: number, prix: number): number {
  const avant = Math.max(0, stock);
  return cout === null || avant + entree === 0 ? prix : Math.round((avant * cout + entree * prix) / (avant + entree));
}

export interface DetailArticle {
  reference: string;
  codeBarres: string;
  categorie: string;
  marque: string;
  unite: string;
  seuil: number | null;
  caracteristiques: string;
}
export const DETAIL_VIDE: DetailArticle = {
  reference: "",
  codeBarres: "",
  categorie: "",
  marque: "",
  unite: "",
  seuil: null,
  caracteristiques: "",
};

export async function lireDetails(base: Base): Promise<{ details: Map<string, DetailArticle>; couts: Map<string, number> }> {
  const details = await base.lire<DetailArticle & { articleId: string }>(
    `SELECT article_id AS articleId, reference, code_barres AS codeBarres, categorie, marque, unite, seuil, caracteristiques FROM article_detail`,
  );
  const couts = await base.lire<{ id: string; cout: number }>(`SELECT article_id AS id, cout FROM article_cout`);
  return {
    details: new Map(details.map(({ articleId, ...d }) => [articleId, d])),
    couts: new Map(couts.map((c) => [c.id, c.cout])),
  };
}

export async function lireLots(base: Base): Promise<Lot[]> {
  const recus = await base.lire<LotRecu>(`SELECT id, article_id AS articleId, article, numero, peremption, recu, fournisseur, le FROM lot`);
  if (recus.length === 0) return [];
  const mouvements = await base.lire<Mouvement>(
    `SELECT article_id AS articleId, ecart, le, lot_id AS lotId, piece_id AS pieceId, libelle, client FROM mouvement_stock
     WHERE article_id IN (SELECT article_id FROM lot) ORDER BY le, op_id, rowid`,
  );
  const [parArticle, lotsDe] = [new Map<string, Mouvement[]>(), new Map<string, LotRecu[]>()];
  for (const m of mouvements) parArticle.set(m.articleId, [...(parArticle.get(m.articleId) ?? []), m]);
  for (const l of recus) lotsDe.set(l.articleId, [...(lotsDe.get(l.articleId) ?? []), l]);
  return [...lotsDe].flatMap(([a, siens]) => repartirLots(siens, parArticle.get(a) ?? []).lots).sort(ordreFefo);
}

export interface Transfert {
  id: string;
  articleId: string;
  nom: string;
  quantite: number;
  de: string | null;
  vers: string | null;
  note: string;
  le: number;
}
export interface Depots {
  /** Ce que contient chaque dépôt. Le magasin principal a le reste du stock. */
  contenu: { depotId: string; articleId: string; quantite: number }[];
  transferts: Transfert[];
}
export async function lireDepots(base: Base): Promise<Depots> {
  return {
    contenu: await base.lire(
      `SELECT depotId, articleId, sum(quantite) AS quantite FROM (
         SELECT vers AS depotId, article_id AS articleId, quantite FROM transfert WHERE vers IS NOT NULL
         UNION ALL SELECT de, article_id, -quantite FROM transfert WHERE de IS NOT NULL
       ) GROUP BY 1, 2 HAVING sum(quantite) <> 0`,
    ),
    transferts: await base.lire(
      `SELECT id, article_id AS articleId, nom, quantite, de, vers, note, le FROM transfert ORDER BY le DESC, id DESC LIMIT 100`,
    ),
  };
}

/** Un code lu par une douchette ou tapé : code-barres ou référence, exactement. */
export const trouverCode = <T extends { detail: DetailArticle | null }>(articles: readonly T[], code: string): T | undefined => {
  const c = code.trim().toLowerCase();
  return c ? articles.find((a) => a.detail && [a.detail.codeBarres, a.detail.reference].some((x) => x.toLowerCase() === c)) : undefined;
};
