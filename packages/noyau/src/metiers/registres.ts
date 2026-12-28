import { z } from "zod";

import { heure, id, jour, libelle, montant, moyen, numero, quelquun, schemaLigne, type Ligne, type Moyen } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Role } from "../droits.ts";
import { schemaFichier, type Fichier } from "../fichiers.ts";
import type { Operation } from "../operations.ts";
import { DIRECTION, type Extension, type Passee, type Qui } from "./extension.ts";
import { REGISTRES } from "./registres-liste.ts";

/**
 * Les registres : tout ce qu'une entreprise tient en fiches (projets, tâches,
 * véhicules, courrier, contrats…), repris des modules de Maria Suite.
 *
 * Un registre est une définition : ses champs, ses statuts, qui le lit et qui
 * l'écrit. Les écrans, les contrôles et les droits en découlent. Un module de
 * plus est une entrée de plus dans `registres-liste.ts`.
 */

export type GenreChamp =
  | "texte"
  | "long"
  | "nombre"
  | "montant"
  | "date"
  | "heure"
  | "telephone"
  | "choix"
  | "oui"
  | "personne"
  | "personnes"
  | "client"
  /** Une adresse https, à ouvrir depuis la fiche. */
  | "lien"
  | "fiche"
  /** Une liste de points à cocher : étapes d'une mission, pièces d'un dossier. */
  | "points"
  /** Articles, quantités et prix. */
  | "lignes"
  /** Une réponse à chaque question de l'enquête liée. */
  | "reponses";

export interface ChampRegistre {
  cle: string;
  nom: string;
  genre: GenreChamp;
  requis?: boolean;
  options?: Record<string, string>;
  /** Pour une fiche liée : le registre où la choisir. */
  registre?: string;
  exemple?: string;
}

export interface StatutRegistre {
  nom: string;
  /** Le verbe du bouton qui y mène. */
  geste?: string;
  /** Une fiche close sort de la liste de travail. */
  clos?: "bien" | "mal";
  /** Seule la direction prend cette décision. */
  direction?: boolean;
  /** Seul qui tient le registre peut le poser, pas une personne simplement concernée. */
  tenu?: boolean;
  /** Seule la direction en fait sortir. */
  verrou?: boolean;
  /** Les statuts d'où l'on peut y venir. Sans cela, tous les statuts ouverts. */
  depuis?: string[];
}

export interface Registre {
  /** Le module qui l'affiche. */
  module: string;
  nom: string;
  /** « Nouvelle tâche », « Nouveau projet ». */
  nouveau: string;
  prefixe?: string;
  champs: ChampRegistre[];
  /** Ce qui nomme la fiche dans les listes. Le premier champ par défaut. */
  titre?: string;
  sous?: string[];
  /** Le montant de la fiche, montré dans les listes. */
  montant?: string;
  /** Montant déduit des autres champs. Les taux sont en centièmes de pour cent. */
  calcul?: { cible: string; lignes: string } | { cible: string; facteurs: [string, string]; diviseur?: number };
  /** Ce montant se règle depuis la fiche et devient une dépense. */
  reglement?: string;
  /** Les seuls statuts où l'on peut régler. Sans cela, tous les statuts ouverts. */
  reglable?: string[];
  /** Le champ qui porte ce que le client doit. Payer la fiche est une recette. */
  encaissement?: string;
  /** Ce montant est un coût pour le projet auquel la fiche est liée. */
  cout?: boolean;
  /** Le champ qui porte le budget à suivre. */
  budget?: string;
  statuts?: Record<string, StatutRegistre>;
  /** Une date à ne pas dépasser, et combien de jours avant on prévient. */
  echeance?: { champ: string; avant: number };
  /** Qui voit toutes les fiches, en plus de la direction et de la comptable. */
  lire?: readonly Role[];
  /** Qui écrit. La direction et la comptable par défaut. */
  ecrire?: readonly Role[];
  /** Chacun peut créer sa propre fiche. */
  chacun?: boolean;
  /** Tout le personnel lit toutes les fiches. */
  tous?: boolean;
  /** Ce que chacun atteste après lecture. */
  accuse?: string;
  /** Titre du fil de suivi, quand la fiche en porte un. */
  suivi?: string;
  /** Photos et fichiers joints. */
  photos?: boolean;
  /** Des fichiers seulement. */
  fichiers?: boolean;
  /** Réservé à la personne et au propriétaire : ni gérant, ni comptable. */
  prive?: boolean;
  /** Après 24 heures, plus personne ne modifie ni ne retire la fiche. */
  scelle?: boolean;
  /** Entrées moins sorties d'un registre de mouvements. */
  solde?: { registre: string; lien: string; quantite: string; sens: string; seuil: string };
  /** À la réception, les articles des lignes entrent en stock. */
  entreeStock?: { statut: string; lignes: string };
  /** À l'expédition, ils en sortent. */
  sortieStock?: { statut: string; lignes: string };
}

const point = z.object({ texte: libelle, fait: z.boolean() });
export type Point = z.infer<typeof point>;
const valeur = z.union([
  z.string().trim().max(6000),
  z.number(),
  z.boolean(),
  z.null(),
  quelquun,
  z.array(point).max(500),
  z.array(schemaLigne).max(100),
  z.array(quelquun).max(100),
  z.array(z.string().trim().max(2000)).max(100),
]);
export type ValeurFiche = z.infer<typeof valeur>;
export type Valeurs = Record<string, ValeurFiche>;

/** Assez pour lire un papier photographié, assez léger pour partir sur un réseau lent. */
export const PHOTO_FICHE_MAX = 200_000;
const lien = {
  registre: z.string().max(40),
  ficheId: id,
  /** Les personnes concernées : elles seules reçoivent la fiche, avec la direction. */
  pour: z.array(id).max(200),
};
const valeurs = z.record(z.string().max(40), valeur);
export const corpsRegistres = {
  "fiche.creee": z.object({ ...lien, numero, par: quelquun.nullable(), valeurs }),
  /** Reprend le numéro et le statut, pour la personne qui découvre la fiche à ce moment-là. */
  "fiche.modifiee": z.object({
    ...lien,
    numero,
    statut: z.string().max(40).nullable().default(null),
    fichiers: z.array(schemaFichier).max(200).default([]),
    valeurs,
  }),
  "fiche.statut": z.object({ ...lien, statut: z.string().max(40), note: z.string().trim().max(1000).default("") }),
  "fiche.note": z.object({ ...lien, texte: z.string().trim().min(1).max(3000) }),
  "fiche.point": z.object({ ...lien, champ: z.string().max(40), rang: z.int().min(0).max(499), fait: z.boolean() }),
  "fiche.lue": z.object({ ...lien, personne: quelquun }),
  /** Reprend de quoi écrire la dépense sans aller chercher la fiche. */
  "fiche.reglee": z.object({ ...lien, montant: montant.min(1), moyen, motif: libelle, libelle }),
  /** Le client paie la fiche, en une ou plusieurs fois. Porte un numéro de ticket, comme une vente. */
  "fiche.encaissee": z
    .object({
      ...lien,
      numero,
      client: quelquun.nullable(),
      montant: montant.min(1),
      libelle,
      paiement: z.discriminatedUnion("genre", [
        z.object({ genre: z.literal("comptant"), moyen }),
        z.object({ genre: z.literal("credit") }),
      ]),
    })
    .refine((v) => v.paiement.genre !== "credit" || v.client, "Un crédit demande un client"),
  /** Prévient les personnes qui ne sont plus concernées, sans rien leur dire de la suite. */
  "fiche.quittee": z.object(lien),
  "fiche.photo": z.object({
    ...lien,
    legende: z.string().trim().max(160).default(""),
    image: z
      .string()
      .max(PHOTO_FICHE_MAX, "Cette photo est trop lourde")
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
  }),
  /** Le fichier lui-même est au serveur ; le journal n'en garde que la référence et l'empreinte. */
  "fiche.fichier": z.object({ ...lien, fichier: schemaFichier }),
  "fiche.retiree": z.object(lien),
} as const;
type TypeFiche = keyof typeof corpsRegistres;
type OperationFiche = Extract<Operation, { type: TypeFiche }>;
const estFiche = (op: { type: string }): op is OperationFiche => op.type.startsWith("fiche.");

const BUREAU: readonly Role[] = [...DIRECTION, "comptable"];
export const registreDe = (cle: string): Registre | undefined => (Object.hasOwn(REGISTRES, cle) ? REGISTRES[cle] : undefined);
export const registresDu = (module: string) => Object.entries(REGISTRES).filter(([, r]) => r.module === module);
const ecrivains = (r: Registre) => r.ecrire ?? BUREAU;
export const peutCreer = (r: Registre, role: Role) => ecrivains(r).includes(role) || Boolean(r.chacun);
/** Qui voit tout le registre, et pas seulement les fiches qui le concernent. */
export const litTout = (r: Registre, role: Role) =>
  r.prive
    ? role === "proprietaire"
    : Boolean(r.tous) || BUREAU.includes(role) || (r.lire?.includes(role) ?? false) || ecrivains(r).includes(role);

const idDe = (v: ValeurFiche | undefined) => (estQuelquun(v) ? v.id : null);
const estQuelquun = (v: ValeurFiche | undefined): v is { id: string; nom: string } => typeof v === "object" && v !== null && "id" in v;
/** Les personnes nommées dans les champs : responsable, participants, bénéficiaire. */
export function concernes(r: Registre, v: Valeurs): string[] {
  return r.champs.flatMap((c) => {
    const x = v[c.cle];
    if (c.genre === "personne") return estQuelquun(x) ? [x.id] : [];
    return c.genre === "personnes" && Array.isArray(x) ? (x as { id: string }[]).map((p) => p.id) : [];
  });
}

/** Le montant déduit, ou null quand il manque de quoi le calculer. */
export function montantCalcule(r: Registre, v: Valeurs): number | null {
  if (!r.calcul) return null;
  if ("lignes" in r.calcul) return ((v[r.calcul.lignes] ?? []) as Ligne[]).reduce((s, l) => s + l.prix * l.quantite, 0);
  const [a, b] = r.calcul.facteurs.map((f) => v[f]);
  return typeof a === "number" && typeof b === "number" ? Math.round((a * b) / (r.calcul.diviseur ?? 1)) : null;
}

export const vide = (v: ValeurFiche | undefined) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** La raison pour laquelle ces valeurs ne conviennent pas à ce registre, ou null. */
export function refusValeurs(r: Registre, v: Valeurs): string | null {
  for (const cle of Object.keys(v)) if (!r.champs.some((c) => c.cle === cle)) return "Cette fiche porte un champ inconnu";
  for (const c of r.champs) {
    const x = v[c.cle];
    if (vide(x)) {
      if (c.requis) return `Renseignez : ${c.nom.toLowerCase()}`;
      continue;
    }
    if (!conforme(c, x!)) return `À corriger : ${c.nom.toLowerCase()}`;
  }
  const calcule = montantCalcule(r, v);
  return calcule !== null && v[r.calcul!.cible] !== calcule ? "Le montant ne correspond pas au calcul" : null;
}
function conforme(c: ChampRegistre, x: ValeurFiche): boolean {
  const liste = (schema: z.ZodType) => z.array(schema).safeParse(x).success;
  switch (c.genre) {
    case "texte":
    case "telephone":
      return typeof x === "string" && x.length <= 300;
    case "lien":
      return typeof x === "string" && x.length <= 500 && /^https:\/\/[^\s]+$/.test(x);
    case "long":
      return typeof x === "string";
    case "nombre":
    case "montant":
      return montant.safeParse(x).success;
    case "date":
      return jour.safeParse(x).success;
    case "heure":
      return heure.safeParse(x).success;
    case "choix":
      return typeof x === "string" && Object.hasOwn(c.options!, x);
    case "oui":
      return typeof x === "boolean";
    case "personne":
    case "client":
    case "fiche":
      return estQuelquun(x);
    case "personnes":
      return liste(quelquun);
    case "points":
      return liste(point);
    case "lignes":
      return liste(schemaLigne);
    case "reponses":
      return liste(z.string());
  }
}

export interface Fiche {
  id: string;
  registre: string;
  numero: string | null;
  valeurs: Valeurs;
  statut: string | null;
  pour: string[];
  par: { id: string; nom: string } | null;
  auteur: string | null;
  le: number;
  suivi: { id: string; le: number; auteur: string | null; statut: string | null; texte: string }[];
  lectures: { id: string; nom: string; le: number }[];
  regle: number;
  /** Ce que le client a payé, ou mis à son compte. */
  encaissements: { id: string; montant: number; moyen: Moyen | null; le: number; auteur: string | null }[];
  photos: { id: string; legende: string; le: number; auteur: string | null }[];
  fichiers: (Fichier & { le: number | null; auteur: string | null })[];
}

type Ligne_ = { id: string; type: string; corps: unknown; faiteLe: number; auteur?: string | null };
/**
 * Rejoue l'histoire des fiches. Une modification peut arriver sans sa création :
 * une personne nouvellement désignée ne reçoit que la suite, qui suffit.
 */
export function rejouer(operations: readonly Ligne_[], qui?: Qui): Fiche[] {
  const fiches = new Map<string, Fiche & { retiree?: boolean }>();
  for (const { corps, ...l } of operations) {
    const op = { type: l.type, corps } as OperationFiche;
    const { registre, ficheId } = op.corps;
    const r = registreDe(registre);
    if (!r) continue;
    let f = fiches.get(ficheId);
    const nouvelle = !f;
    if (!f) {
      f = {
        id: ficheId,
        registre,
        numero: null,
        valeurs: {},
        statut: r.statuts ? Object.keys(r.statuts)[0]! : null,
        pour: op.corps.pour,
        par: null,
        auteur: null,
        le: l.faiteLe,
        suivi: [],
        lectures: [],
        regle: 0,
        encaissements: [],
        photos: [],
        fichiers: [],
      };
      fiches.set(ficheId, f);
    }
    const trace = { id: l.id, le: l.faiteLe, auteur: l.auteur ?? null };
    switch (op.type) {
      case "fiche.creee":
        // Une horloge en retard ne doit pas effacer une modification déjà lue.
        if (Object.keys(f.valeurs).length === 0) f.valeurs = op.corps.valeurs;
        Object.assign(f, { numero: op.corps.numero, par: op.corps.par, auteur: trace.auteur, le: l.faiteLe });
        break;
      case "fiche.modifiee":
        f.valeurs = op.corps.valeurs;
        f.pour = op.corps.pour;
        if (nouvelle)
          Object.assign(f, {
            numero: op.corps.numero,
            statut: op.corps.statut ?? f.statut,
            fichiers: (op.corps.fichiers ?? []).map((x) => ({ ...x, le: null, auteur: null })),
          });
        break;
      case "fiche.statut":
        f.statut = op.corps.statut;
        f.suivi.push({ ...trace, statut: op.corps.statut, texte: op.corps.note });
        break;
      case "fiche.note":
        f.suivi.push({ ...trace, statut: null, texte: op.corps.texte });
        break;
      case "fiche.point": {
        const { champ, rang, fait } = op.corps;
        const points = f.valeurs[champ];
        if (Array.isArray(points))
          f.valeurs = { ...f.valeurs, [champ]: (points as Point[]).map((p, i) => (i === rang ? { ...p, fait } : p)) };
        break;
      }
      case "fiche.lue":
        if (!f.lectures.some((x) => x.id === op.corps.personne.id)) f.lectures.push({ ...op.corps.personne, le: l.faiteLe });
        break;
      case "fiche.reglee":
        f.regle += op.corps.montant;
        // Entièrement réglée : elle se classe d'elle-même.
        if (r.statuts?.reglee && f.regle >= montantDu(f)) f.statut = "reglee";
        break;
      case "fiche.encaissee": {
        const { montant, paiement } = op.corps;
        f.encaissements.push({ ...trace, montant, moyen: paiement.genre === "comptant" ? paiement.moyen : null });
        break;
      }
      case "fiche.quittee": {
        const partis = op.corps.pour;
        f.pour = f.pour.filter((p) => !partis.includes(p));
        // Chez la personne qui part, la fiche s'en va ; elle reviendra en entier si on la lui confie de nouveau.
        if (qui?.personneId && partis.includes(qui.personneId) && !litTout(r, qui.role)) fiches.delete(ficheId);
        break;
      }
      case "fiche.photo":
        f.photos.push({ ...trace, legende: op.corps.legende });
        break;
      case "fiche.fichier":
        if (!f.fichiers.some((x) => x.id === op.corps.fichier.id))
          f.fichiers.push({ ...op.corps.fichier, le: trace.le, auteur: trace.auteur });
        break;
      case "fiche.retiree":
        f.retiree = true;
    }
  }
  return [...fiches.values()].filter((f) => !f.retiree && Object.keys(f.valeurs).length > 0);
}

export const statutDe = (f: Pick<Fiche, "registre" | "statut">): StatutRegistre | undefined =>
  f.statut ? registreDe(f.registre)?.statuts?.[f.statut] : undefined;

type Acteur = { role: Role; personneId: string | null };
const AVANT_SCELLE = 24 * 3_600_000;
/** Le délai d'une erreur de manipulation est passé : l'archive ne bouge plus. */
export const estScellee = (f: Fiche, maintenant = Date.now()) =>
  Boolean(registreDe(f.registre)?.scelle) && maintenant - f.le > AVANT_SCELLE;
/** Modifier la fiche elle-même : qui écrit dans le registre, ou son auteur tant qu'elle est ouverte. */
export const peutModifier = (f: Fiche, qui: Acteur, maintenant = Date.now()) => {
  const r = registreDe(f.registre)!;
  if (estScellee(f, maintenant)) return false;
  if (ecrivains(r).includes(qui.role)) return true;
  // Le propriétaire n'a pas toujours une fiche : ses propres archives n'ont alors pas d'auteur.
  if (r.prive && f.par === null) return qui.role === "proprietaire";
  return Boolean(r.chacun) && qui.personneId !== null && f.par?.id === qui.personneId && !statutDe(f)?.clos;
};
/** La faire avancer : aussi les personnes qui en sont chargées. */
export const peutSuivre = (f: Fiche, qui: Acteur, maintenant = Date.now()) =>
  peutModifier(f, qui, maintenant) || (!registreDe(f.registre)!.scelle && qui.personneId !== null && f.pour.includes(qui.personneId));

export function gestesPossibles(f: Fiche, qui: Acteur): [cle: string, statut: StatutRegistre][] {
  const statuts = registreDe(f.registre)!.statuts;
  if (!statuts || !peutSuivre(f, qui)) return [];
  const actuel = statutDe(f);
  return Object.entries(statuts).filter(([cle, s]) => {
    if (cle === f.statut) return false;
    if (actuel?.verrou && !DIRECTION.includes(qui.role)) return false;
    if (s.tenu && !ecrivains(registreDe(f.registre)!).includes(qui.role)) return false;
    if (s.direction && !DIRECTION.includes(qui.role)) return false;
    // On ne valide pas son propre travail, sauf le propriétaire.
    if (s.direction && qui.role !== "proprietaire" && qui.personneId !== null && f.par?.id === qui.personneId) return false;
    return s.depuis ? s.depuis.includes(f.statut!) : !actuel?.clos && Boolean(s.geste);
  });
}
function montantDu(f: Fiche): number {
  const champ = registreDe(f.registre)!.reglement;
  const du = champ ? f.valeurs[champ] : 0;
  return typeof du === "number" ? du : 0;
}
export const resteARegler = (f: Fiche) => (statutDe(f)?.clos === "mal" ? 0 : Math.max(0, montantDu(f) - f.regle));
/** Ce qui peut être réglé maintenant : une dépense à approuver ne l'est pas encore. */
export const aRegler = (f: Fiche) => {
  const { reglable } = registreDe(f.registre)!;
  return !reglable || reglable.includes(f.statut!) ? resteARegler(f) : 0;
};

/** Tout ce que le client a payé ou mis à son compte. */
export const encaisseDe = (f: Pick<Fiche, "encaissements">) => f.encaissements.reduce((s, x) => s + x.montant, 0);
export function aEncaisser(f: Fiche): number {
  const champ = registreDe(f.registre)!.encaissement;
  const prix = champ ? f.valeurs[champ] : 0;
  return typeof prix === "number" && statutDe(f)?.clos !== "mal" ? Math.max(0, prix - encaisseDe(f)) : 0;
}
const PAIEMENT_RECU = "Le client a déjà payé, en tout ou en partie";

function refusFiche(op: Operation, qui: Qui, passees: readonly Passee[]): string | null {
  if (!estFiche(op)) return null;
  const r = registreDe(op.corps.registre);
  if (!r) return "Registre inconnu";
  const [f] = rejouer(passees);
  const oublies = (v: Valeurs) => (concernes(r, v).some((p) => !op.corps.pour.includes(p)) ? "Une personne concernée manque" : null);
  if (op.type === "fiche.creee") {
    if (passees.length > 0) return "Cette fiche existe déjà";
    if (!peutCreer(r, qui.role)) return "Votre accès ne permet pas de créer cette fiche";
    if ((op.corps.par?.id ?? null) !== qui.personneId) return "Cette fiche porte le nom d’une autre personne";
    return refusValeurs(r, op.corps.valeurs) ?? oublies(op.corps.valeurs);
  }
  if (!f || f.registre !== op.corps.registre) return "Fiche introuvable";
  // L'heure du serveur fait foi : reculer l'horloge d'un appareil ne descelle rien.
  if (r.scelle && passees.some((p) => p.type === "fiche.creee" && p.recueLe && Date.now() - p.recueLe.getTime() > AVANT_SCELLE))
    return "Cette archive est scellée";
  const reserve = "Cette fiche est réservée à qui la tient";
  switch (op.type) {
    case "fiche.modifiee":
      if (r.encaissement && encaisseDe(f) > 0) {
        const { client } = op.corps.valeurs;
        if (Number(op.corps.valeurs[r.encaissement]) < encaisseDe(f)) return "Le prix passerait sous ce que le client a déjà payé";
        if (idDe(client) !== idDe(f.valeurs.client)) return PAIEMENT_RECU;
      }
      if (r.reglement && f.regle > 0 && op.corps.valeurs[r.reglement] !== f.valeurs[r.reglement]) return "Un règlement a déjà été fait";
      return peutModifier(f, qui, op.faiteLe) ? (refusValeurs(r, op.corps.valeurs) ?? oublies(op.corps.valeurs)) : reserve;
    case "fiche.retiree":
      if (f.regle > 0) return "Un règlement a déjà été fait";
      if (encaisseDe(f) > 0) return PAIEMENT_RECU;
      return peutModifier(f, qui, op.faiteLe) ? null : reserve;
    case "fiche.quittee":
      if (op.corps.pour.some((p) => f.pour.includes(p))) return "Cette personne est encore concernée";
      return peutModifier(f, qui, op.faiteLe) ? null : reserve;
    case "fiche.encaissee": {
      if (!r.encaissement) return "Cette fiche ne s’encaisse pas";
      const tient = ecrivains(r).includes(qui.role) || BUREAU.includes(qui.role);
      if (!tient && !peutSuivre(f, qui, op.faiteLe)) return reserve;
      if (op.corps.paiement.genre === "credit" && !tient) return "Seul le bureau peut accorder un crédit";
      if (op.corps.client && op.corps.client.id !== idDe(f.valeurs.client)) return "Ce n’est pas le client de cette fiche";
      return op.corps.montant > aEncaisser(f) ? "Le montant dépasse ce que le client doit encore" : null;
    }
    case "fiche.statut":
      if (r.statuts?.[op.corps.statut]?.clos === "mal") {
        if (f.regle > 0) return "Un règlement a déjà été fait";
        if (encaisseDe(f) > 0) return PAIEMENT_RECU;
      }
      return gestesPossibles(f, qui).some(([cle]) => cle === op.corps.statut) ? null : "Ce changement n’est pas possible pour vous";
    case "fiche.reglee":
      if (!r.reglement || !BUREAU.includes(qui.role)) return "Votre accès ne permet pas de régler";
      return op.corps.montant > aRegler(f) ? "Le montant dépasse le reste à régler" : null;
    case "fiche.lue":
      return op.corps.personne.id === qui.personneId ? null : "On n’atteste que pour soi-même";
    case "fiche.note":
    case "fiche.point":
    case "fiche.photo":
    case "fiche.fichier":
      if (op.type === "fiche.fichier" && !r.photos && !r.fichiers) return "Ce registre ne prend pas de fichier";
      return peutSuivre(f, qui, op.faiteLe) || (op.type === "fiche.note" && r.tous) ? null : reserve;
  }
}

export const extensionRegistres: Extension = {
  // Aucune table : les fiches se rejouent depuis le journal.
  tables: {},
  appliquer: async () => undefined,
  suite: (op) => (estFiche(op) ? { prefixe: "fiche.", champs: [[["ficheId"], op.corps.ficheId]] } : null),
  controler: refusFiche,
  numeroter(op) {
    // Le même compteur que les ventes : un ticket de caisse reste un ticket de caisse.
    if (op.type === "fiche.encaissee") return ["compteur", ""];
    if (op.type !== "fiche.creee") return null;
    const prefixe = registreDe(op.corps.registre)?.prefixe;
    return prefixe ? [`compteur_${op.corps.registre}`, prefixe] : null;
  },
};

export const voitFiche = (qui: Qui, corps: unknown) => {
  const { registre, pour } = corps as { registre: string; pour: string[] };
  const r = registreDe(registre);
  return Boolean(r) && (litTout(r!, qui.role) || (qui.personneId !== null && pour.includes(qui.personneId)));
};

export async function lireFiches(base: Base, qui: Qui): Promise<Fiche[]> {
  const lignes = await base.lire<{ id: string; type: string; corps: string; faiteLe: number; auteur: string | null }>(
    // L'image se lit à part, au moment de la montrer.
    `SELECT id, type, CASE type WHEN 'fiche.photo' THEN json_remove(corps, '$.image') ELSE corps END AS corps, faite_le AS faiteLe, auteur
     FROM operation WHERE type >= 'fiche.' AND type < 'fiche/' AND refus IS NULL ORDER BY faite_le, id`,
  );
  return rejouer(
    lignes.map((l) => ({ ...l, corps: JSON.parse(l.corps) })),
    qui,
  ).sort((a, b) => b.le - a.le);
}

export const nomDeFiche = (f: Pick<Fiche, "registre" | "valeurs">): string => {
  const r = registreDe(f.registre)!;
  return texteDe(
    r.champs.find((c) => c.cle === (r.titre ?? r.champs[0]!.cle))!,
    f.valeurs,
  );
};
/** La valeur d'un champ, en mots. Les montants et les dates sont mis en forme par l'écran. */
export function texteDe(c: ChampRegistre, v: Valeurs): string {
  const x = v[c.cle];
  if (vide(x)) return "";
  if (c.genre === "choix") return c.options![x as string] ?? "";
  if (c.genre === "oui") return x ? "Oui" : "Non";
  if (estQuelquun(x)) return x.nom;
  if (c.genre === "personnes") return (x as { nom: string }[]).map((p) => p.nom).join(", ");
  if (c.genre === "points") return `${(x as Point[]).filter((p) => p.fait).length} sur ${(x as Point[]).length}`;
  return typeof x === "object" ? "" : String(x);
}

/** Entrées moins sorties : ce qu'il reste d'une fourniture. */
export function soldeDe(f: Fiche, toutes: readonly Fiche[]): number | null {
  const s = registreDe(f.registre)?.solde;
  if (!s) return null;
  return toutes
    .filter((m) => m.registre === s.registre && (m.valeurs[s.lien] as { id?: string } | null)?.id === f.id)
    .reduce((t, m) => t + Number(m.valeurs[s.quantite]) * (m.valeurs[s.sens] === "sortie" ? -1 : 1), 0);
}

/** Les fiches qui désignent celle-ci, registre par registre. */
export function fichesLiees(f: Fiche, toutes: readonly Fiche[]) {
  return Object.entries(REGISTRES).flatMap(([cle, r]) =>
    r.champs
      .filter((c) => c.genre === "fiche" && c.registre === f.registre)
      .map((c) => ({
        cle,
        registre: r,
        champ: c.cle,
        fiches: toutes.filter((x) => x.registre === cle && (x.valeurs[c.cle] as { id?: string } | null)?.id === f.id),
      })),
  );
}
const montantDe = (f: Fiche) => {
  const champ = registreDe(f.registre)!.montant;
  const x = champ ? f.valeurs[champ] : 0;
  return typeof x === "number" ? x : 0;
};
/** Ce qu'un projet a déjà coûté : fiches de dépense et bons de caisse décaissés. */
export const coutDe = (
  f: Fiche,
  toutes: readonly Fiche[],
  bons: readonly { projet: { id: string } | null; montant: number; statut: string }[],
) =>
  fichesLiees(f, toutes)
    .filter((l) => l.registre.cout)
    .flatMap((l) => l.fiches)
    .filter((x) => statutDe(x)?.clos !== "mal")
    .reduce((s, x) => s + montantDe(x), 0) +
  bons.filter((b) => b.projet?.id === f.id && b.statut === "payee").reduce((s, b) => s + b.montant, 0);

/** Retard ou approche d'une échéance, en jours restants. Null : rien à signaler. */
export function alerteDe(f: Fiche, aujourdhui: string): number | null {
  const e = registreDe(f.registre)?.echeance;
  const date = e && f.valeurs[e.champ];
  if (!e || typeof date !== "string" || !date || statutDe(f)?.clos) return null;
  const reste = Math.round((Date.parse(date) - Date.parse(aujourdhui)) / 86_400_000);
  return reste <= e.avant ? reste : null;
}
