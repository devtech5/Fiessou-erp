import { z } from "zod";

import {
  calculerSolde,
  centiemesDeMinutes,
  feriesProposes,
  heureDe,
  jourDe,
  jourSemaine,
  joursDecomptes,
  minutesDe,
  minutesEntre,
  retardMinutes,
  type OptionsDecompte,
  type Solde,
} from "../calendrier.ts";
import { heure, id, jour, libelle, numero, quelquun, texte } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Operation } from "../operations.ts";
import { completer, DIRECTION, type Extension, type Passee, type Qui } from "./extension.ts";

/**
 * Présences, permissions et congés, repris de Maria Suite.
 *
 * Chacun note son arrivée sur son téléphone ; le gardien la note à l'entrée
 * pour ceux qui n'en ont pas. Seule la direction corrige une heure.
 */

export const NATURES_CONGE = {
  paye: "Congé payé",
  maladie: "Maladie",
  maternite: "Maternité",
  paternite: "Paternité",
  evenement_familial: "Événement familial",
  sans_solde: "Congé sans solde",
} as const;
export type NatureConge = keyof typeof NATURES_CONGE;

export const MOTIFS_PERMISSION = [
  "Rendez-vous médical",
  "Démarche administrative",
  "Événement familial",
  "Enfant malade",
  "Raison personnelle",
] as const;

/** Comment le temps d'une permission est compté : la direction le choisit en accordant. */
export const TRAITEMENTS = {
  payee: "Payée",
  a_recuperer: "À récupérer",
  deduite_conges: "Déduite des congés",
  non_payee: "Non payée",
} as const;
export type Traitement = keyof typeof TRAITEMENTS;

const cles = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const reglagesPresences = z.object({
  arrivee: heure,
  depart: heure,
  /** Minutes de retard pardonnées. */
  tolerance: z.int().min(0).max(120),
  /** 1 = lundi, 7 = dimanche. */
  joursTravailles: z.array(z.int().min(1).max(7)).min(1).max(7),
  /** Centièmes de jour gagnés par mois de travail : 220 = 2,2 jours. */
  centiemesParMois: z.int().min(0).max(1000),
  /** Ouvrables : du lundi au samedi. Ouvrés : les jours où l'on travaille ici. */
  decompte: z.enum(["ouvrables", "ouvres"]),
  /** Les fêtes musulmanes sont fixées chaque année : on les ajoute, on ne les devine pas. */
  feries: z.array(z.object({ jour, libelle })).max(100),
});
export type ReglagesPresences = z.output<typeof reglagesPresences>;
/** Le code du travail ivoirien : 2,2 jours ouvrables par mois de service. */
export const REGLAGES_PRESENCES: ReglagesPresences = {
  arrivee: "08:00",
  depart: "17:00",
  tolerance: 15,
  joursTravailles: [1, 2, 3, 4, 5],
  centiemesParMois: 220,
  decompte: "ouvrables",
  feries: [],
};

export const corpsPresences = {
  "presence.notee": z.object({
    personne: quelquun,
    sens: z.enum(["arrivee", "depart"]),
    /** Null : c'est l'heure de l'appareil, au moment où l'on appuie. */
    correction: z.object({ jour, heure, motif: texte }).nullable().default(null),
  }),
  "reglages.presences": reglagesPresences,
  "conge.demande": z.object({
    congeId: id,
    /** Quelques heures, des journées entières, ou un vrai congé. */
    genre: z.enum(["permission", "absence", "conge"]),
    nature: z.enum(cles(NATURES_CONGE)).nullable().default(null),
    motif: libelle,
    detail: texte,
    debut: jour,
    fin: jour,
    heureDebut: heure.nullable().default(null),
    heureFin: heure.nullable().default(null),
    demandeur: quelquun,
    service: z.string().max(80).nullable().default(null),
    numero,
  }),
  "conge.annule": z.object({ congeId: id, demandeur: quelquun }),
  "conge.decide": z.object({
    congeId: id,
    demandeur: quelquun,
    accord: z.boolean(),
    raison: texte,
    /** Pour une permission ou une absence accordée. */
    traitement: z.enum(cles(TRAITEMENTS)).nullable().default(null),
  }),
  /** Le solde connu avant Fiessou : le décompte repart de ce jour. */
  "conge.solde": z.object({ personne: quelquun, jour, centiemes: z.int().min(-10_000).max(30_000) }),
} as const;

type Demande = z.output<(typeof corpsPresences)["conge.demande"]>;

/** Une permission se régularise après coup, mais pas indéfiniment. */
export const REGULARISATION_JOURS = 30;
/** Au-delà, ce n'est plus une absence : c'est un congé. */
export const ABSENCE_MAX_JOURS = 31;
const JOUR = 86_400_000;
const minuit = (j: string) => Date.parse(`${j}T00:00:00Z`);

/** La raison d'un refus, ou null. La direction peut saisir une date plus ancienne. */
export function refusDates(d: Demande, aujourdhui: string, direction: boolean): string | null {
  if (d.genre === "permission") {
    if (d.fin !== d.debut) return "Une permission tient dans une seule journée. Pour plusieurs jours, demandez une absence.";
    if (!d.heureDebut || !d.heureFin) return "Donnez l’heure de départ et l’heure de retour.";
    if (minutesEntre(d.heureDebut, d.heureFin) <= 0) return "L’heure de retour doit suivre l’heure de départ.";
  } else {
    if (d.fin < d.debut) return "Le dernier jour est avant le premier.";
    if (d.genre === "absence" && (minuit(d.fin) - minuit(d.debut)) / JOUR + 1 > ABSENCE_MAX_JOURS)
      return `Une absence dure ${ABSENCE_MAX_JOURS} jours au plus. Au-delà, demandez un congé.`;
    if (d.genre === "conge" && !d.nature) return "Choisissez le genre de congé.";
  }
  if (!direction && minuit(d.debut) < minuit(aujourdhui) - REGULARISATION_JOURS * JOUR)
    return `Cette date a plus de ${REGULARISATION_JOURS} jours. Voyez avec la direction.`;
  return null;
}

type Periode = Pick<Demande, "debut" | "fin" | "heureDebut" | "heureFin">;
export function seChevauchent(a: Periode, b: Periode): boolean {
  if (a.debut > b.fin || b.debut > a.fin) return false;
  // Une journée entière couvre toutes ses heures.
  if (!a.heureDebut || !a.heureFin || !b.heureDebut || !b.heureFin) return true;
  return a.heureDebut < b.heureFin && b.heureDebut < a.heureFin;
}

function refusConge(op: Operation, qui: Qui, passees: readonly Passee[]): string | null {
  const direction = DIRECTION.includes(qui.role);
  if (op.type === "presence.notee") {
    if (op.corps.correction) return direction ? null : "Seule la direction corrige une heure";
    return direction || qui.role === "gardien" || op.corps.personne.id === qui.personneId ? null : "On ne note que sa propre présence";
  }
  if (op.type !== "conge.demande" && op.type !== "conge.annule" && op.type !== "conge.decide") return null;
  const connus = new Map<string, Demande & { accord: boolean | null; annule: boolean }>();
  for (const p of passees as Operation[]) {
    if (p.type === "conge.demande") connus.set(p.corps.congeId, { ...p.corps, accord: null, annule: false });
    else if (p.type === "conge.decide" || p.type === "conge.annule") {
      const c = connus.get(p.corps.congeId);
      if (c && p.type === "conge.decide") c.accord = p.corps.accord;
      else if (c) c.annule = true;
    }
  }
  const { congeId, demandeur } = op.corps;
  const sien = demandeur.id === qui.personneId;
  const c = connus.get(congeId);
  const aujourdhui = jourDe(op.faiteLe);
  if (op.type === "conge.demande") {
    if (c) return "Cette demande existe déjà";
    if (!sien && !direction) return "On ne demande que pour soi-même";
    const enCours = [...connus.values()].some((x) => !x.annule && x.accord !== false && seChevauchent(x, op.corps));
    return refusDates(op.corps, aujourdhui, direction) ?? (enCours ? "Une autre demande couvre déjà ces dates" : null);
  }
  if (!c) return "Demande introuvable";
  if (c.annule) return "Cette demande a été retirée";
  if (op.type === "conge.annule") {
    if (c.accord === false) return "Cette demande est déjà refusée";
    if (direction) return null;
    if (!sien) return "Cette demande n’est pas à vous";
    return c.accord && c.debut <= aujourdhui ? "Elle a déjà commencé : voyez avec la direction" : null;
  }
  if (c.accord !== null) return "Une décision est déjà prise";
  if (sien && qui.role !== "proprietaire") return "On ne valide pas sa propre demande";
  return op.corps.accord && c.genre !== "conge" && !op.corps.traitement ? "Dites comment ce temps est compté" : null;
}

export const extensionPresences: Extension = {
  tables: {
    pointage: `id TEXT PRIMARY KEY, personne_id TEXT NOT NULL, sens TEXT NOT NULL, jour TEXT NOT NULL, heure TEXT NOT NULL,
      corrige INTEGER NOT NULL, le INTEGER NOT NULL`,
    conge: `id TEXT PRIMARY KEY, demande TEXT, personne_id TEXT, le INTEGER, accord INTEGER, raison TEXT, traitement TEXT,
      decision_op TEXT, annule INTEGER NOT NULL DEFAULT 0`,
    conge_solde: `id TEXT PRIMARY KEY, personne_id TEXT NOT NULL, jour TEXT NOT NULL, centiemes INTEGER NOT NULL, le INTEGER NOT NULL`,
    reglage: `id TEXT PRIMARY KEY, nom TEXT NOT NULL, valeur TEXT NOT NULL, le INTEGER NOT NULL`,
  },
  async appliquer(base, op) {
    switch (op.type) {
      case "presence.notee": {
        const { personne, sens, correction } = op.corps;
        return base.ecrire(`INSERT INTO pointage VALUES (?, ?, ?, ?, ?, ?, ?)`, [
          op.id,
          personne.id,
          sens,
          correction?.jour ?? jourDe(op.faiteLe),
          correction?.heure ?? heureDe(op.faiteLe),
          correction ? 1 : 0,
          op.faiteLe,
        ]);
      }
      case "conge.demande":
        return completer(base, "conge", op.corps.congeId, {
          demande: JSON.stringify(op.corps),
          personne_id: op.corps.demandeur.id,
          le: op.faiteLe,
        });
      case "conge.annule":
        return completer(base, "conge", op.corps.congeId, { annule: 1 });
      case "conge.decide":
        return completer(base, "conge", op.corps.congeId, {
          accord: op.corps.accord ? 1 : 0,
          raison: op.corps.raison,
          traitement: op.corps.traitement,
          decision_op: op.id,
        });
      case "conge.solde":
        return base.ecrire(`INSERT INTO conge_solde VALUES (?, ?, ?, ?, ?)`, [
          op.id,
          op.corps.personne.id,
          op.corps.jour,
          op.corps.centiemes,
          op.faiteLe,
        ]);
      case "reglages.presences":
        return base.ecrire(`INSERT INTO reglage VALUES (?, 'presences', ?, ?)`, [op.id, JSON.stringify(op.corps), op.faiteLe]);
    }
  },
  suite: (op) =>
    op.type === "conge.demande" || op.type === "conge.annule" || op.type === "conge.decide"
      ? { prefixe: "conge.", champs: [[["demandeur", "id"], op.corps.demandeur.id]] }
      : null,
  controler: refusConge,
  numeroter: (op) => (op.type === "conge.demande" ? ["compteur_conge", "C"] : null),
};

/** Le dernier réglage enregistré, ou celui de départ. */
export async function lireReglage<T>(base: Base, nom: string, depart: T): Promise<T> {
  const [r] = await base.lire<{ valeur: string }>(`SELECT valeur FROM reglage WHERE nom = ? ORDER BY le DESC, id DESC LIMIT 1`, [nom]);
  return r ? (JSON.parse(r.valeur) as T) : depart;
}

export interface Conge extends Demande {
  id: string;
  le: number;
  statut: "attente" | "accorde" | "refuse" | "annule";
  raison: string | null;
  traitement: Traitement | null;
  decidePar: string | null;
}
export interface Presence {
  personneId: string;
  jour: string;
  arrivee: string | null;
  depart: string | null;
  corrige: boolean;
}
export interface Rh {
  reglages: ReglagesPresences;
  presences: Presence[];
  conges: Conge[];
  /** Null : la date d'embauche manque, on ne devine pas un solde. */
  soldes: Record<string, Solde | null>;
}

export async function lireRh(base: Base, aujourdhui: string): Promise<Rh> {
  const reglages = await lireReglage(base, "presences", REGLAGES_PRESENCES);
  const pointages = await base.lire<{ personneId: string; sens: "arrivee" | "depart"; jour: string; heure: string; corrige: number }>(
    // Les corrections en dernier, la plus récente à la fin : elle gagne.
    `SELECT personne_id AS personneId, sens, jour, heure, corrige FROM pointage WHERE jour >= ? ORDER BY corrige, le, id`,
    [`${Number(aujourdhui.slice(0, 4)) - 1}${aujourdhui.slice(4)}`],
  );
  const presences = new Map<string, Presence>();
  for (const p of pointages) {
    const cle = `${p.personneId} ${p.jour}`;
    const ligne = presences.get(cle) ?? { personneId: p.personneId, jour: p.jour, arrivee: null, depart: null, corrige: false };
    const avant = ligne[p.sens];
    // Sans correction : la première arrivée et le dernier départ.
    ligne[p.sens] =
      p.corrige || avant === null
        ? p.heure
        : p.sens === "arrivee"
          ? p.heure < avant
            ? p.heure
            : avant
          : p.heure > avant
            ? p.heure
            : avant;
    if (p.corrige) ligne.corrige = true;
    presences.set(cle, ligne);
  }
  const lignes = await base.lire<{
    id: string;
    demande: string;
    le: number;
    accord: number | null;
    raison: string | null;
    traitement: Traitement | null;
    annule: number;
    decidePar: string | null;
  }>(
    `SELECT c.id, c.demande, c.le, c.accord, c.raison, c.traitement, c.annule, o.auteur AS decidePar
     FROM conge c LEFT JOIN operation o ON o.id = c.decision_op WHERE c.demande IS NOT NULL ORDER BY c.le DESC, c.id DESC`,
  );
  const conges = lignes.map(({ demande, accord, annule, ...c }): Conge => ({
    ...(JSON.parse(demande) as Demande),
    ...c,
    statut: annule ? "annule" : accord === null ? "attente" : accord ? "accorde" : "refuse",
  }));

  const soldes: Rh["soldes"] = {};
  const embauches = await base.lire<{ id: string; embauche: string }>(
    `SELECT personne_id AS id, embauche FROM contrat ORDER BY maj_le, maj_op`,
  );
  const reprises = await base.lire<{ id: string; jour: string; centiemes: number }>(
    `SELECT personne_id AS id, jour, centiemes FROM conge_solde ORDER BY le, id`,
  );
  const departs = new Map<string, { jour: string; centiemes: number }>(embauches.map((e) => [e.id, { jour: e.embauche, centiemes: 0 }]));
  for (const r of reprises) departs.set(r.id, r);
  for (const [personneId, depart] of departs) {
    const siens = conges.filter((c) => c.demandeur.id === personneId && c.debut >= depart.jour);
    const jours = (statut: Conge["statut"]) => siens.filter((c) => c.statut === statut).reduce((s, c) => s + joursPris(c, reglages), 0);
    soldes[personneId] = calculerSolde({
      depuis: depart.jour,
      aujourdhui,
      centiemesParMois: reglages.centiemesParMois,
      reprise: depart.centiemes,
      ajustements: 0,
      pris: jours("accorde"),
      enAttente: jours("attente"),
    });
  }
  return { reglages, presences: [...presences.values()], conges, soldes };
}

/** Les fériés fixes et ceux calés sur Pâques, plus ceux que l'entreprise a ajoutés. */
export function feriesDe(r: ReglagesPresences, annees: readonly number[]): Map<string, string> {
  const connus = [...new Set(annees)].flatMap((a) => feriesProposes("CI", a));
  return new Map([...connus, ...r.feries].map((f) => [f.jour, f.libelle]));
}
export function optionsDecompte(r: ReglagesPresences, debut: string, fin: string): OptionsDecompte {
  const [a, b] = [Number(debut.slice(0, 4)), Number(fin.slice(0, 4))];
  return {
    decompte: r.decompte,
    joursTravailles: r.joursTravailles,
    feries: new Set(
      feriesDe(
        r,
        Array.from({ length: Math.min(b - a, 5) + 1 }, (_, i) => a + i),
      ).keys(),
    ),
  };
}

/** La durée d'une demande, en centièmes de jour. */
export function dureeConge(c: Pick<Conge, "genre" | "debut" | "fin" | "heureDebut" | "heureFin">, r: ReglagesPresences): number {
  if (c.genre === "permission") return centiemesDeMinutes(minutesEntre(c.heureDebut!, c.heureFin!), minutesEntre(r.arrivee, r.depart));
  return joursDecomptes(c.debut, c.fin, optionsDecompte(r, c.debut, c.fin));
}
/** Ce que cette demande enlève au solde de congés. */
export const joursPris = (c: Conge, r: ReglagesPresences) =>
  (c.genre === "conge" ? c.nature === "paye" : c.traitement === "deduite_conges") ? dureeConge(c, r) : 0;
/** Ce temps n'est pas payé : la paie le retient. */
export const nonPaye = (c: Conge) => (c.genre === "conge" ? c.nature === "sans_solde" : c.traitement === "non_payee");

export type EtatJour =
  | { etat: "present"; arrivee: string | null; depart: string | null; retard: number }
  | { etat: "conge" | "ferie"; libelle: string }
  | { etat: "repos" | "absent" | "avenir" | "hors_contrat" };

/** Une présence notée l'emporte sur tout : quelqu'un venu un jour férié est venu. */
export function etatDuJour(
  rh: Rh,
  personneId: string,
  jour: string,
  maintenant: { jour: string; heure: string },
  feries: ReadonlyMap<string, string>,
  contrat: { embauche: string; fin: string | null } | null,
): EtatJour {
  const { reglages: r } = rh;
  const p = rh.presences.find((x) => x.personneId === personneId && x.jour === jour);
  if (p)
    return {
      etat: "present",
      arrivee: p.arrivee,
      depart: p.depart,
      retard: p.arrivee ? retardMinutes(p.arrivee, r.arrivee, r.tolerance) : 0,
    };
  if (contrat && (jour < contrat.embauche || (contrat.fin && jour > contrat.fin))) return { etat: "hors_contrat" };
  const c = rh.conges.find(
    (x) => x.statut === "accorde" && x.genre !== "permission" && x.demandeur.id === personneId && x.debut <= jour && jour <= x.fin,
  );
  if (c) return { etat: "conge", libelle: c.nature ? NATURES_CONGE[c.nature] : c.motif };
  const ferie = feries.get(jour);
  if (ferie) return { etat: "ferie", libelle: ferie };
  if (!r.joursTravailles.includes(jourSemaine(jour))) return { etat: "repos" };
  // On ne dit pas « absent » à sept heures du matin.
  if (jour > maintenant.jour || (jour === maintenant.jour && minutesDe(maintenant.heure) <= minutesDe(r.arrivee) + r.tolerance))
    return { etat: "avenir" };
  return { etat: "absent" };
}
