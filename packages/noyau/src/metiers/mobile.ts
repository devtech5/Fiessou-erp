import { z } from "zod";

import { id, libelle, montant, MOYENS, numero, type Moyen } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Entreprise, Metier } from "../profil.ts";
import { normaliserTelephone } from "../telephone.ts";
import { ECART_CAISSE } from "./cloture.ts";
import { ecrireFiche, MAJ, type Extension, type Passee } from "./extension.ts";
import { lireSoldes, type Solde } from "./soldes.ts";

/**
 * Le point mobile money, repris de VSN : guichet, réseaux, commissions.
 *
 * Fiessou tient le registre, il n'envoie pas d'argent : l'agent fait la
 * transaction dans l'application de l'opérateur, puis la note ici. L'argent
 * d'un dépôt ou d'un retrait appartient au client. Il change donc la caisse et
 * le solde du réseau, jamais les recettes. Seule la commission est une recette.
 */
export const avecMobile = (e: Pick<Entreprise, "metier" | "guichet">) => e.metier === "mobile" || (peutOuvrirGuichet(e.metier) && !!e.guichet);

/** Une boutique tient souvent un guichet à côté de ses ventes : elle l'ouvre dans ses paramètres, sans deuxième activité. */
export const peutOuvrirGuichet = (metier: Metier) => metier === "boutique";

export const RESEAUX = ["wave", "orange", "mtn", "moov"] as const satisfies readonly Moyen[];
export type Reseau = (typeof RESEAUX)[number];
const reseau = z.enum(RESEAUX);

/** Au dépôt, l'agent reçoit des espèces et envoie des UV ; au retrait, c'est l'inverse. */
export const TRANSACTIONS = {
  depot: { nom: "Dépôt", entre: true },
  retrait: { nom: "Retrait", entre: false },
  transfert: { nom: "Transfert", entre: true },
  credit: { nom: "Crédit téléphone", entre: true },
  facture: { nom: "Paiement de facture", entre: true },
} as const;
export type GenreTransaction = keyof typeof TRANSACTIONS;
const genre = z.enum(Object.keys(TRANSACTIONS) as [GenreTransaction, ...GenreTransaction[]]);

const court = (max: number) => z.string().trim().max(max).default("");
const reglageReseau = z.object({
  actif: z.boolean(),
  /** Le numéro du compte marchand. */
  compte: court(40),
  /** La commission attendue, en centièmes de pour cent : 50 veut dire 0,5 %. */
  taux: z.int().min(0).max(2000),
});

export const corpsMobile = {
  "mobile.transaction": z
    .object({
      transactionId: id,
      genre,
      reseau,
      montant: montant.min(1),
      client: z.object({ numero: z.string().trim().min(1, "Il manque le numéro du client").max(40), nom: court(160) }),
      /** Donnée par l'opérateur : c'est elle qu'il demande en cas de réclamation. */
      reference: court(60),
      /** Au-delà du plafond de l'agent : rien ne bouge avant l'accord du responsable. */
      aValider: z.boolean().default(false),
      numero,
    })
    .refine((t) => t.genre === "facture" || normaliserTelephone(t.client.numero) === t.client.numero, "Numéro mobile mal écrit"),
  "mobile.decidee": z.object({ transactionId: id, accord: z.boolean() }),
  "mobile.annulee": z.object({ transactionId: id, motif: libelle }),
  /** Versée par l'opérateur sur le compte du réseau. */
  "mobile.commission": z.object({ reseau, montant: montant.min(1) }),
  "mobile.reglages": z.object({
    /** Toujours la même valeur : elle sert à retrouver les réglages dans le journal. */
    cle: z.literal("reglages").default("reglages"),
    /** Null : l'agent n'a pas de plafond. */
    plafond: montant.min(1).nullable(),
    reseaux: z.object({ wave: reglageReseau, orange: reglageReseau, mtn: reglageReseau, moov: reglageReseau }),
  }),
} as const;

export type ReglagesMobile = Omit<z.output<(typeof corpsMobile)["mobile.reglages"]>, "cle">;
const AU_DEPART = { actif: true, compte: "", taux: 0 };
/** Le plafond vient de VSN. Les taux restent à zéro : chaque opérateur fixe les siens. */
export const REGLAGES_MOBILE: ReglagesMobile = {
  plafond: 500_000,
  reseaux: { wave: AU_DEPART, orange: AU_DEPART, mtn: AU_DEPART, moov: AU_DEPART },
};

type TypeMobile = keyof typeof corpsMobile;
type OperationMobile = {
  [T in TypeMobile]: { id: string; faiteLe: number; type: T; corps: z.output<(typeof corpsMobile)[T]> };
}[TypeMobile];
const estMobile = (op: { type: string }): op is OperationMobile => op.type in corpsMobile;

export const extensionMobile: Extension = {
  tables: {
    mobile_transaction: `id TEXT PRIMARY KEY, op_id TEXT NOT NULL, numero TEXT, genre TEXT NOT NULL, reseau TEXT NOT NULL, compte TEXT NOT NULL,
      montant INTEGER NOT NULL, especes INTEGER NOT NULL, client TEXT NOT NULL, nom TEXT NOT NULL, reference TEXT NOT NULL,
      a_valider INTEGER NOT NULL, le INTEGER NOT NULL`,
    mobile_decision: `id TEXT PRIMARY KEY, accord INTEGER NOT NULL`,
    mobile_annulation: `id TEXT PRIMARY KEY, motif TEXT NOT NULL`,
    mobile_reglages: `id TEXT PRIMARY KEY, valeur TEXT NOT NULL, ${MAJ}`,
  },
  async appliquer(base, op) {
    switch (op.type) {
      case "mobile.transaction": {
        const { transactionId, genre, reseau, montant, client, reference, aValider, numero } = op.corps;
        return base.ecrire(`INSERT OR IGNORE INTO mobile_transaction VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
          transactionId,
          op.id,
          numero,
          genre,
          reseau,
          MOYENS[reseau],
          montant,
          TRANSACTIONS[genre].entre ? montant : -montant,
          client.numero,
          client.nom,
          reference,
          aValider ? 1 : 0,
          op.faiteLe,
        ]);
      }
      case "mobile.decidee":
        return base.ecrire(`INSERT OR IGNORE INTO mobile_decision VALUES (?, ?)`, [op.corps.transactionId, op.corps.accord ? 1 : 0]);
      case "mobile.annulee":
        return base.ecrire(`INSERT OR IGNORE INTO mobile_annulation VALUES (?, ?)`, [op.corps.transactionId, op.corps.motif]);
      case "mobile.reglages": {
        const { plafond, reseaux } = op.corps;
        return ecrireFiche(base, "mobile_reglages", ["id"], op, { id: "reglages", valeur: JSON.stringify({ plafond, reseaux }) });
      }
    }
  },
  suite: (op) => {
    if (op.type === "mobile.transaction")
      return {
        prefixe: "mobile.",
        champs: [
          [["transactionId"], op.corps.transactionId],
          [["cle"], "reglages"],
        ],
      };
    if (op.type === "mobile.decidee" || op.type === "mobile.annulee")
      return { prefixe: "mobile.", champs: [[["transactionId"], op.corps.transactionId]] };
    return null;
  },
  controler(op, qui, passees) {
    if (!estMobile(op)) return null;
    const histoire = passees as readonly (Passee & OperationMobile)[];
    const avant = histoire.find((p) => p.type === "mobile.transaction");
    if (op.type === "mobile.transaction") {
      if (avant) return "Cette transaction existe déjà";
      const plafond = plafondDe(histoire);
      if (qui.role === "vendeur" && plafond !== null && op.corps.montant > plafond && !op.corps.aValider)
        return "Au-dessus de votre plafond, il faut l’accord du responsable";
      return null;
    }
    if (op.type !== "mobile.decidee" && op.type !== "mobile.annulee") return null;
    if (avant?.type !== "mobile.transaction") return "Transaction introuvable";
    if (histoire.some((p) => p.type === "mobile.annulee")) return "Cette transaction est déjà annulée";
    const decision = histoire.find((p) => p.type === "mobile.decidee");
    if (op.type === "mobile.decidee") {
      if (!avant.corps.aValider) return "Cette transaction n’attend pas d’accord";
      return decision ? "Une décision est déjà prise" : null;
    }
    if (decision?.type === "mobile.decidee" && !decision.corps.accord) return "Cette transaction a été refusée";
    return null;
  },
  numeroter: (op) => (op.type === "mobile.transaction" ? ["compteur_mobile", "MM"] : null),
};

/** Les réglages les plus récents gagnent, quel que soit leur ordre d'arrivée. */
function plafondDe(histoire: readonly (Passee & OperationMobile)[]): number | null {
  let dernier: (Passee & OperationMobile) | null = null;
  for (const p of histoire)
    if (p.type === "mobile.reglages" && (!dernier || p.faiteLe > dernier.faiteLe || (p.faiteLe === dernier.faiteLe && p.id > dernier.id)))
      dernier = p;
  return dernier?.type === "mobile.reglages" ? dernier.corps.plafond : REGLAGES_MOBILE.plafond;
}

export type StatutTransaction = "attente" | "faite" | "refusee" | "annulee";
export interface Transaction {
  id: string;
  numero: string | null;
  genre: GenreTransaction;
  reseau: Reseau;
  montant: number;
  client: string;
  nom: string;
  reference: string;
  le: number;
  auteur: string | null;
  statut: StatutTransaction;
  /** Un accord a été demandé, puis donné. */
  accordee: boolean;
  motif: string | null;
}

export interface EtatMobile {
  reglages: ReglagesMobile;
  /** Celles du jour, et celles qui attendent un accord. Un agent ne voit que les siennes. */
  transactions: Transaction[];
  /** Null pour un agent : son appareil ne reçoit pas les dépenses, son solde serait faux. */
  soldes: Solde[] | null;
  /** Les soldes d'ouverture ont été donnés. */
  ouvert: boolean;
}

export interface FiltreTransactions {
  debut: number;
  fin?: number;
  /** Ajoute celles qui attendent un accord, même plus anciennes. */
  attente?: boolean;
  /** Celles d'une seule personne, sur tous ses appareils. Null : avant que l'appareil sache qui le tient. */
  auteur?: string | null;
}

export async function lireTransactions(base: Base, { debut, fin, attente, auteur }: FiltreTransactions): Promise<Transaction[]> {
  const lignes = await base.lire<Omit<Transaction, "statut" | "accordee"> & { aValider: number; accord: number | null }>(
    `SELECT t.id, t.numero, t.genre, t.reseau, t.montant, t.client, t.nom, t.reference, t.le, o.auteur,
            t.a_valider AS aValider, d.accord, a.motif
     FROM mobile_transaction t JOIN operation o ON o.id = t.op_id
     LEFT JOIN mobile_decision d ON d.id = t.id LEFT JOIN mobile_annulation a ON a.id = t.id
     WHERE ((t.le >= ? AND t.le < ?) OR (? = 1 AND t.a_valider = 1 AND d.accord IS NULL AND a.id IS NULL))
       AND (? = 1 OR o.auteur IS ?)
     ORDER BY t.le DESC, t.id DESC`,
    [debut, fin ?? Number.MAX_SAFE_INTEGER, attente ? 1 : 0, auteur === undefined ? 1 : 0, auteur ?? null],
  );
  return lignes.map(({ aValider, accord, ...t }) => ({
    ...t,
    accordee: aValider === 1 && accord === 1,
    statut: t.motif !== null ? "annulee" : aValider === 0 || accord === 1 ? "faite" : accord === 0 ? "refusee" : "attente",
  }));
}

/** `agent` : le nom d'une personne qui ne voit que son propre travail. */
export async function lireMobile(base: Base, debutJour: number, agent?: { nom: string | null }): Promise<EtatMobile> {
  const [r] = await base.lire<{ valeur: string }>(`SELECT valeur FROM mobile_reglages`);
  return {
    reglages: r ? (JSON.parse(r.valeur) as ReglagesMobile) : REGLAGES_MOBILE,
    transactions: await lireTransactions(base, { debut: debutJour, attente: true, ...(agent && { auteur: agent.nom }) }),
    soldes: agent ? null : await lireSoldes(base),
    ouvert: (await base.lire(`SELECT 1 FROM fonds WHERE motif <> ? LIMIT 1`, [ECART_CAISSE])).length > 0,
  };
}

export interface Volume {
  nom: string;
  nombre: number;
  montant: number;
}
export interface PointMobile {
  nombre: number;
  montant: number;
  parGenre: Volume[];
  parReseau: Volume[];
  parAgent: Volume[];
  /** Jour par jour, dans l'ordre. */
  parJour: Volume[];
  /** Selon les taux des réglages : une attente, pas une recette. */
  commission: number;
}

/** Le point d'activité d'une période. Seules comptent les transactions faites. */
export function pointMobile(transactions: readonly Transaction[], reglages: ReglagesMobile, jourDe: (t: number) => string): PointMobile {
  const faites = transactions.filter((t) => t.statut === "faite");
  const grouper = (cle: (t: Transaction) => string) => {
    const groupes = new Map<string, Volume>();
    for (const t of faites) {
      const nom = cle(t);
      const v = groupes.get(nom) ?? { nom, nombre: 0, montant: 0 };
      groupes.set(nom, { nom, nombre: v.nombre + 1, montant: v.montant + t.montant });
    }
    return [...groupes.values()].sort((a, b) => b.montant - a.montant);
  };
  const parReseau = grouper((t) => t.reseau);
  return {
    nombre: faites.length,
    montant: faites.reduce((s, t) => s + t.montant, 0),
    parGenre: grouper((t) => TRANSACTIONS[t.genre].nom),
    parReseau: parReseau.map((v) => ({ ...v, nom: MOYENS[v.nom as Reseau] })),
    parAgent: grouper((t) => t.auteur ?? "Sans nom"),
    parJour: grouper((t) => jourDe(t.le)).sort((a, b) => a.nom.localeCompare(b.nom)),
    // Un entier, arrondi une seule fois par réseau.
    commission: parReseau.reduce((s, v) => s + Math.floor((v.montant * reglages.reseaux[v.nom as Reseau].taux) / 10_000), 0),
  };
}
