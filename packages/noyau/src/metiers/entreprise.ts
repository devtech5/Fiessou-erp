import { z } from "zod";

import { id, libelle, montant, MOYENS, moyen, quelquun, type Moyen } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Acces } from "../droits.ts";
import type { Entreprise, Metier } from "../profil.ts";
import { completer, DIRECTION, type Extension, type Qui } from "./extension.ts";

/**
 * Le module Entreprise : demandes d'argent, avances, caisse et banque, visiteurs.
 *
 * L'employé demande, la direction décide, la comptable paie. Le paiement est
 * une dépense dans la comptabilité commune : rien n'est ressaisi.
 */

/** Les activités qui vendent un travail ou un projet, plus qu’un article au comptoir. */
export const BUREAUX: readonly Metier[] = ["bureau", "construction", "communication", "distribution"];
const EN_EQUIPE: readonly Metier[] = [...BUREAUX, "transport"];
/** Dès deux personnes pour un bureau. Un petit commerce ne voit rien de tout cela. */
export const avecDemandes = (e: Pick<Entreprise, "taille" | "metier">) =>
  e.taille === "entreprise" || (e.taille === "equipe" && EN_EQUIPE.includes(e.metier));
/** Un transporteur tient ses courses en fiches, même seul. */
export const avecFiches = (e: Pick<Entreprise, "taille" | "metier">) => avecDemandes(e) || e.metier === "transport";
/** Services et visiteurs : seulement au-delà de dix personnes. */
export const grandeEntreprise = (e: Pick<Entreprise, "taille">) => e.taille === "entreprise";

/** Les accès proposés sur une fiche : on ne parle de gardien qu'à une grande entreprise. */
export function accesPour(e: Pick<Entreprise, "taille" | "metier">): Acces[] {
  // Un chauffeur entre comme employé : il ne voit que ses courses.
  if (!avecDemandes(e)) return e.metier === "transport" ? ["employe", "vendeur", "gerant"] : ["vendeur", "gerant"];
  return ["employe", "comptable", "gerant", "vendeur", ...(grandeEntreprise(e) ? (["gardien"] as const) : [])];
}

export const MOTIFS_ACHAT = [
  "Fournitures, petit matériel",
  "Carburant",
  "Transport, taxi, livraison",
  "Frais de mission",
  "Entretien, réparation",
  "Crédit téléphone, internet",
  "Réception, restauration",
  "Divers",
] as const;
export const MOTIF_AVANCE = "Avance sur salaire";
const detail = z.string().trim().max(300).default("");

export const corpsEntreprise = {
  "demande.faite": z.object({
    demandeId: id,
    genre: z.enum(["achat", "avance"]),
    motif: libelle,
    detail,
    montant: montant.min(1),
    demandeur: quelquun,
    service: z.string().max(80).nullable().default(null),
    /** Le projet qui supporte la dépense. */
    projet: quelquun.nullable().default(null),
    /** Donné par l'appareil, même sans réseau. */
    numero: z.string().max(20).nullable().default(null),
  }),
  "demande.annulee": z.object({ demandeId: id, demandeur: quelquun }),
  "demande.decidee": z.object({ demandeId: id, demandeur: quelquun, accord: z.boolean(), raison: detail }),
  /** Reprend la demande en entier : la dépense reste lisible sans aller la chercher. */
  "demande.payee": z.object({
    demandeId: id,
    genre: z.enum(["achat", "avance"]),
    motif: libelle,
    detail,
    montant: montant.min(1),
    demandeur: quelquun,
    moyen,
  }),
  /** Une avance retenue sur un salaire : elle ne fait rien entrer en caisse. */
  "avance.retenue": z.object({ personne: quelquun, montant: montant.min(1) }),
  /** Sans « de », l'argent vient de l'extérieur. Sans « vers », il quitte l'entreprise. */
  "fonds.mouvement": z
    .object({ montant: montant.min(1), de: moyen.nullable(), vers: moyen.nullable(), motif: libelle })
    .refine((f) => f.de !== f.vers, "Choisissez deux comptes différents"),
  "visite.arrivee": z.object({
    visiteId: id,
    nom: libelle,
    telephone: z.string().trim().max(40).default(""),
    motif: detail,
    /** Null : une livraison, ou quelqu'un qui ne vient voir personne en particulier. */
    hote: quelquun.nullable(),
  }),
  "visite.depart": z.object({ visiteId: id, hote: quelquun.nullable() }),
} as const;

export type TypeEntreprise = keyof typeof corpsEntreprise;
export type OperationEntreprise = {
  [T in TypeEntreprise]: { id: string; faiteLe: number; type: T; corps: z.output<(typeof corpsEntreprise)[T]> };
}[TypeEntreprise];
export const estEntreprise = (op: { type: string }): op is OperationEntreprise => op.type in corpsEntreprise;

export const libelleDemande = (d: { motif: string; detail: string; demandeur: { nom: string } }) =>
  [d.motif, d.detail, d.demandeur.nom].filter(Boolean).join(", ");

/** L'écriture comptable d'un paiement est faite par le dépôt, comme toute dépense. */
async function appliquer(base: Base, op: { type: string }): Promise<void> {
  if (!estEntreprise(op)) return;
  switch (op.type) {
    case "demande.faite": {
      const { demandeId, demandeur, genre, motif, detail, montant, service, numero, projet } = op.corps;
      return completer(base, "demande", demandeId, {
        numero,
        genre,
        motif,
        detail,
        montant,
        demandeur_id: demandeur.id,
        demandeur: demandeur.nom,
        service,
        projet: projet && JSON.stringify(projet),
        le: op.faiteLe,
      });
    }
    case "demande.annulee":
      return completer(base, "demande", op.corps.demandeId, { annulee: 1 });
    case "demande.decidee":
      return completer(base, "demande", op.corps.demandeId, {
        accord: op.corps.accord ? 1 : 0,
        raison: op.corps.raison,
        decision_op: op.id,
      });
    case "demande.payee":
      return completer(base, "demande", op.corps.demandeId, { payee_le: op.faiteLe, payee_op: op.id, moyen: MOYENS[op.corps.moyen] });
    case "avance.retenue":
      return base.ecrire(`INSERT INTO retenue VALUES (?, ?, ?, ?, ?)`, [
        op.id,
        op.corps.personne.id,
        op.corps.personne.nom,
        op.corps.montant,
        op.faiteLe,
      ]);
    case "fonds.mouvement": {
      const { de, vers, montant, motif } = op.corps;
      return base.ecrire(`INSERT INTO fonds VALUES (?, ?, ?, ?, ?, ?)`, [
        op.id,
        de && MOYENS[de],
        vers && MOYENS[vers],
        montant,
        motif,
        op.faiteLe,
      ]);
    }
    case "visite.arrivee": {
      const { visiteId, nom, telephone, motif, hote } = op.corps;
      return completer(base, "visite", visiteId, {
        nom,
        telephone,
        motif,
        hote_id: hote?.id ?? null,
        hote: hote?.nom ?? null,
        arrivee_le: op.faiteLe,
      });
    }
    case "visite.depart":
      return completer(base, "visite", op.corps.visiteId, { depart_le: op.faiteLe });
  }
}

export const extensionEntreprise: Extension = {
  tables: {
    demande: `id TEXT PRIMARY KEY, numero TEXT, genre TEXT, motif TEXT, detail TEXT, montant INTEGER, demandeur_id TEXT, demandeur TEXT,
      service TEXT, projet TEXT, le INTEGER, accord INTEGER, raison TEXT, decision_op TEXT, annulee INTEGER NOT NULL DEFAULT 0,
      payee_le INTEGER, payee_op TEXT, moyen TEXT`,
    retenue: `id TEXT PRIMARY KEY, personne_id TEXT NOT NULL, personne TEXT NOT NULL, montant INTEGER NOT NULL, le INTEGER NOT NULL`,
    fonds: `id TEXT PRIMARY KEY, de TEXT, vers TEXT, montant INTEGER NOT NULL, motif TEXT NOT NULL, le INTEGER NOT NULL`,
    visite: `id TEXT PRIMARY KEY, nom TEXT, telephone TEXT, motif TEXT, hote_id TEXT, hote TEXT, arrivee_le INTEGER, depart_le INTEGER`,
  },
  appliquer,
  suite: (op) =>
    op.type.startsWith("demande.")
      ? { prefixe: "demande.", champs: [[["demandeId"], (op.corps as { demandeId: string }).demandeId]] }
      : null,
  controler: (op, qui, passees) => (estEntreprise(op) ? refusDemande(op, qui, histoireDe(passees)) : null),
  numeroter: (op) => (op.type === "demande.faite" ? ["compteur_demande", "BC"] : null),
};

/** Ce qu'il faut savoir d'une demande avant d'accepter la suite. */
export interface Histoire {
  demande: { demandeurId: string; montant: number; genre: string } | null;
  accord: boolean | null;
  annulee: boolean;
  payee: boolean;
}

/** Une demande ne se décide et ne se paie qu'une fois. */
export function refusDemande(op: OperationEntreprise, qui: Qui, h: Histoire): string | null {
  if (!op.type.startsWith("demande.")) return null;
  const { demandeur } = op.corps as { demandeur: { id: string } };
  const sienne = demandeur.id === qui.personneId;
  if (op.type === "demande.faite") {
    if (h.demande) return "Ce bon existe déjà";
    return sienne || [...DIRECTION, "comptable"].includes(qui.role) ? null : "On ne demande que pour soi-même";
  }
  if (!h.demande || h.demande.demandeurId !== demandeur.id) return "Bon introuvable";
  if (h.annulee) return "Ce bon est annulé";
  if (h.payee) return "Ce bon est déjà décaissé";
  if (op.type === "demande.annulee") return sienne || DIRECTION.includes(qui.role) ? null : "Ce bon n’est pas le vôtre";
  if (op.type === "demande.decidee") {
    if (h.accord !== null) return "Une décision est déjà prise";
    return sienne && qui.role !== "proprietaire" ? "On n’approuve pas son propre bon" : null;
  }
  if (op.type === "demande.payee") {
    if (!h.accord) return "Ce bon n’est pas encore approuvé";
    if (op.corps.montant !== h.demande.montant || op.corps.genre !== h.demande.genre) return "Le décaissement ne correspond pas au bon";
  }
  return null;
}

export function histoireDe(operations: readonly { type: string; corps: unknown }[]): Histoire {
  const h: Histoire = { demande: null, accord: null, annulee: false, payee: false };
  for (const { type, corps } of operations as OperationEntreprise[]) {
    if (type === "demande.faite") {
      const c = corps as z.output<(typeof corpsEntreprise)["demande.faite"]>;
      h.demande = { demandeurId: c.demandeur.id, montant: c.montant, genre: c.genre };
    } else if (type === "demande.decidee") h.accord = (corps as { accord: boolean }).accord;
    else if (type === "demande.annulee") h.annulee = true;
    else if (type === "demande.payee") h.payee = true;
  }
  return h;
}

/** À qui parle cette opération : la personne qui demande, qui rembourse, ou qui reçoit la visite. */
export function concerne(op: { type: string; corps: unknown }, personneId: string | null): boolean {
  if (!personneId) return false;
  const c = op.corps as Partial<Record<"demandeur" | "personne" | "hote", { id: string } | null>>;
  return [c.demandeur, c.personne, c.hote].some((p) => p?.id === personneId);
}

export type Statut = "attente" | "validee" | "refusee" | "annulee" | "payee";
export interface Demande {
  id: string;
  numero: string | null;
  genre: "achat" | "avance";
  motif: string;
  detail: string;
  montant: number;
  demandeur: { id: string; nom: string };
  service: string | null;
  projet: { id: string; nom: string } | null;
  le: number;
  statut: Statut;
  raison: string | null;
  decideePar: string | null;
  payeePar: string | null;
  payeeLe: number | null;
  moyen: string | null;
}
export interface Visite {
  id: string;
  nom: string;
  telephone: string;
  motif: string;
  hote: { id: string; nom: string } | null;
  arrivee: number;
  depart: number | null;
}
export interface Bureau {
  demandes: Demande[];
  visites: Visite[];
  /** Ce qu'il y a dans chaque caisse, depuis le premier jour. */
  soldes: { moyen: Moyen; nom: string; montant: number }[];
  fonds: { id: string; de: string | null; vers: string | null; montant: number; motif: string; le: number }[];
  avances: { id: string; nom: string; reste: number }[];
  /** Dépenses du mois passées par une demande, service par service. */
  parService: { nom: string; montant: number }[];
  /** Toutes les dépenses du mois. */
  depenseMois: number;
}

const AVANCES = `SELECT demandeur_id AS id, demandeur AS nom, montant, payee_le AS le FROM demande WHERE genre = 'avance' AND payee_op IS NOT NULL
  UNION ALL SELECT personne_id, personne, -montant, le FROM retenue`;

export async function lireBureau(base: Base, debutMois: number): Promise<Bureau> {
  const demandes = await base.lire<
    Omit<Demande, "demandeur" | "statut" | "projet"> & {
      demandeur_id: string;
      demandeur: string;
      projet: string | null;
      accord: number | null;
      annulee: number;
    }
  >(
    `SELECT d.id, d.numero, d.genre, d.motif, d.detail, d.montant, d.demandeur_id, d.demandeur, d.service, d.projet, d.le, d.raison, d.accord,
            d.annulee, d.payee_le AS payeeLe, d.moyen, o.auteur AS decideePar, p.auteur AS payeePar
     FROM demande d LEFT JOIN operation o ON o.id = d.decision_op LEFT JOIN operation p ON p.id = d.payee_op
     WHERE d.montant IS NOT NULL
     ORDER BY (d.annulee = 0 AND d.payee_op IS NULL AND coalesce(d.accord, 1) = 1) DESC, d.le DESC LIMIT 200`,
  );
  const visites = await base.lire<Omit<Visite, "hote"> & { hote_id: string | null; hote: string | null }>(
    `SELECT id, nom, telephone, motif, hote_id, hote, arrivee_le AS arrivee, depart_le AS depart
     FROM visite WHERE nom IS NOT NULL ORDER BY (depart_le IS NULL) DESC, arrivee_le DESC LIMIT 200`,
  );
  const soldes = new Map(
    (
      await base.lire<{ nom: string; montant: number }>(
        `SELECT nom, sum(montant) AS montant FROM (
           SELECT moyen AS nom, CASE genre WHEN 'depense' THEN -montant ELSE montant END AS montant FROM ecriture WHERE genre <> 'credit'
           UNION ALL SELECT vers, montant FROM fonds WHERE vers IS NOT NULL
           UNION ALL SELECT de, -montant FROM fonds WHERE de IS NOT NULL
         ) GROUP BY nom`,
      )
    ).map((s) => [s.nom, s.montant]),
  );
  return {
    demandes: demandes.map(({ demandeur_id, demandeur, projet, accord, annulee, ...d }) => ({
      ...d,
      projet: projet ? (JSON.parse(projet) as Demande["projet"]) : null,
      demandeur: { id: demandeur_id, nom: demandeur },
      statut: annulee ? "annulee" : d.payeeLe !== null ? "payee" : accord === null ? "attente" : accord ? "validee" : "refusee",
    })),
    visites: visites.map(({ hote_id, hote, ...v }) => ({ ...v, hote: hote_id ? { id: hote_id, nom: hote! } : null })),
    soldes: (Object.keys(MOYENS) as Moyen[]).map((m) => ({ moyen: m, nom: MOYENS[m], montant: soldes.get(MOYENS[m]) ?? 0 })),
    fonds: await base.lire(`SELECT id, de, vers, montant, motif, le FROM fonds ORDER BY le DESC, id DESC LIMIT 100`),
    avances: await base.lire(
      `SELECT id, max(nom) AS nom, sum(montant) AS reste FROM (${AVANCES}) GROUP BY id HAVING sum(montant) > 0 ORDER BY 2 COLLATE NOCASE`,
    ),
    parService: await base.lire(
      `SELECT coalesce(service, 'Sans service') AS nom, sum(montant) AS montant FROM demande
       WHERE payee_le >= ? GROUP BY 1 ORDER BY 2 DESC, 1`,
      [debutMois],
    ),
    depenseMois: (
      await base.lire<{ n: number }>(`SELECT coalesce(sum(montant), 0) AS n FROM ecriture WHERE genre = 'depense' AND le >= ?`, [debutMois])
    )[0]!.n,
  };
}

/** Pour payer un salaire : l'avance encore due, et ce qui a déjà été retenu depuis `debut`. */
export async function lireAvance(base: Base, personneId: string, debut: number): Promise<{ reste: number; retenu: number }> {
  const [a] = await base.lire<{ reste: number }>(`SELECT coalesce(sum(montant), 0) AS reste FROM (${AVANCES}) WHERE id = ?`, [personneId]);
  const [r] = await base.lire<{ retenu: number }>(
    `SELECT coalesce(sum(montant), 0) AS retenu FROM retenue WHERE personne_id = ? AND le >= ?`,
    [personneId, debut],
  );
  return { reste: a!.reste, retenu: r!.retenu };
}
