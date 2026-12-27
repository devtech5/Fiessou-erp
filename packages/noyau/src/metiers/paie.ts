import { z } from "zod";

import { finDeMois, jourDecompte, joursDecomptes, joursEntre } from "../calendrier.ts";
import { id, jour, libelle, mois, montant, MOYENS, moyen, numero, quelquun } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Corps, Operation } from "../operations.ts";
import {
  BAREME_CI,
  calculerBulletinPaie,
  partsFiscalesDe,
  refusBareme,
  retenueAbsence,
  type BaremePaie,
  type CalculBulletin,
} from "./bareme.ts";
import { completer, ecrireFiche, MAJ, type Extension, type Passee, type Qui } from "./extension.ts";
import { dureeConge, joursPris, lireReglage, nonPaye, optionsDecompte, type Rh } from "./presences.ts";

/**
 * Contrats et bulletins de paie, repris de Maria Suite.
 *
 * Un bulletin garde ses montants, son barème et la situation du salarié le jour
 * où il est fait : changer un taux ou un salaire ne réécrit jamais le passé.
 */

export const CONTRATS = { cdi: "CDI", cdd: "CDD", stage: "Stage", journalier: "Journalier" } as const;
export const SITUATIONS = { celibataire: "Célibataire", marie: "Marié(e)", divorce: "Divorcé(e)", veuf: "Veuf ou veuve" } as const;
export const NATURES_LIGNE = {
  imposable: "Prime ou heures en plus",
  non_imposable: "Indemnité non imposable",
  retenue: "Retenue",
} as const;
export type NatureLigne = keyof typeof NATURES_LIGNE;
const cles = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const taux = z.int().min(0).max(5000);
const schemaBareme = z
  .object({
    cnpsRetraiteSalarieBp: taux,
    cnpsRetraitePatronalBp: taux,
    cnpsPlafondMensuel: montant,
    prestationsFamilialesBp: taux,
    accidentTravailBp: taux,
    plafondPrestationsMensuel: montant,
    cmuSalarie: montant,
    cmuPatronal: montant,
    impotSurBrut: z.boolean(),
    tranchesImpot: z.array(z.object({ seuil: montant, tauxBp: z.int().min(0).max(6000) })).max(20),
    reductionParDemiPart: montant,
    contributionEmployeurBp: taux,
    taxeApprentissageBp: taux,
    formationContinueBp: taux,
  })
  .superRefine((b, c) => {
    const refus = refusBareme(b);
    if (refus) c.addIssue({ code: "custom", message: refus });
  });

const ligne = z.object({ libelle, montant: montant.min(1), nature: z.enum(cles(NATURES_LIGNE)) });
export type LigneBulletin = z.infer<typeof ligne>;
const CALCUL = [
  "brut",
  "assietteCnps",
  "cnpsSalarie",
  "baseImposable",
  "impotBrut",
  "ricf",
  "impot",
  "cmuSalarie",
  "net",
  "cnpsPatronal",
  "assiettePrestations",
  "prestationsFamiliales",
  "accidentTravail",
  "cmuPatronal",
  "chargesPatronales",
  "contributionEmployeur",
  "taxeApprentissage",
  "formationContinue",
  "taxesEmployeur",
  "coutTotal",
] as const satisfies readonly (keyof CalculBulletin)[];
const schemaCalcul = z.object(Object.fromEntries(CALCUL.map((c) => [c, montant])) as Record<(typeof CALCUL)[number], typeof montant>);
const centiemes = z.int().min(0).max(10_000);

export const corpsPaie = {
  "contrat.enregistre": z
    .object({
      personne: quelquun,
      type: z.enum(cles(CONTRATS)),
      embauche: jour,
      fin: jour.nullable().default(null),
      situation: z.enum(cles(SITUATIONS)),
      enfants: z.int().min(0).max(30),
      cnps: z.string().trim().max(40).default(""),
      categorie: z.string().trim().max(40).default(""),
      salaire: montant.min(1),
      /** Indemnité mensuelle de transport, ni cotisée ni imposée. */
      transport: montant.default(0),
    })
    .refine((c) => !c.fin || c.fin >= c.embauche, "La fin du contrat est avant l’embauche"),
  "reglages.paie": z.object({ bareme: schemaBareme, verifie: z.boolean() }),
  "bulletin.etabli": z.object({
    bulletinId: id,
    numero,
    personne: quelquun,
    mois,
    poste: z.string().max(80),
    embauche: jour,
    cnps: z.string().max(40).default(""),
    categorie: z.string().max(40).default(""),
    parts: z.int().min(10).max(50),
    salaireBase: montant,
    retenueAbsence: montant.default(0),
    joursMois: centiemes,
    joursNonPayes: centiemes.default(0),
    congesPris: centiemes.default(0),
    soldeConges: z.int().nullable().default(null),
    lignes: z.array(ligne).max(20),
    /** Part des lignes « retenue » qui rembourse une avance. */
    avance: montant.default(0),
    bareme: schemaBareme,
    /** Figé : une version future de Fiessou ne changera pas un ancien bulletin. */
    calcul: schemaCalcul,
  }),
  "bulletin.annule": z.object({ bulletinId: id, personne: quelquun, raison: libelle }),
  /** Reprend de quoi écrire la dépense sans aller chercher le bulletin. */
  "bulletin.paye": z.object({ bulletinId: id, personne: quelquun, mois, montant, avance: montant.default(0), moyen }),
  "cotisations.versees": z.object({ organisme: z.enum(["cnps", "impot"]), mois, montant: montant.min(1), moyen }),
} as const;

export type Contrat = z.output<(typeof corpsPaie)["contrat.enregistre"]>;
type Etabli = z.output<(typeof corpsPaie)["bulletin.etabli"]>;
export type ReglagesPaie = z.output<(typeof corpsPaie)["reglages.paie"]>;
export const REGLAGES_PAIE: ReglagesPaie = { bareme: BAREME_CI, verifie: false };
export const ORGANISMES = { cnps: "Cotisations CNPS et CMU", impot: "Impôt sur salaires" } as const;
export const LIBELLE_AVANCE = "Remboursement d’avance";

const sommeDe = (lignes: readonly LigneBulletin[], nature: NatureLigne) =>
  lignes.filter((l) => l.nature === nature).reduce((s, l) => s + l.montant, 0);

export const calculDe = (b: Pick<Etabli, "salaireBase" | "retenueAbsence" | "lignes" | "parts">, bareme: BaremePaie): CalculBulletin =>
  calculerBulletinPaie(
    {
      salaireBase: b.salaireBase,
      retenueAbsence: b.retenueAbsence,
      primesImposables: sommeDe(b.lignes, "imposable"),
      indemnitesNonImposables: sommeDe(b.lignes, "non_imposable"),
      retenuesDiverses: sommeDe(b.lignes, "retenue"),
      partsFiscales: b.parts,
    },
    bareme,
  );

function refusBulletin(op: Operation, qui: Qui, passees: readonly Passee[]): string | null {
  if (op.type !== "bulletin.etabli" && op.type !== "bulletin.annule" && op.type !== "bulletin.paye") return null;
  const connus = new Map<string, { b: Etabli; annule: boolean; paye: boolean }>();
  for (const p of passees as Operation[])
    if (p.type === "bulletin.etabli") connus.set(p.corps.bulletinId, { b: p.corps, annule: false, paye: false });
  for (const p of passees as Operation[]) {
    const b = p.type === "bulletin.annule" || p.type === "bulletin.paye" ? connus.get(p.corps.bulletinId) : undefined;
    if (b && p.type === "bulletin.annule") b.annule = true;
    else if (b) b.paye = true;
  }
  if (op.corps.personne.id === qui.personneId && qui.role !== "proprietaire") return "On ne fait pas sa propre paie";
  const connu = connus.get(op.corps.bulletinId);
  if (op.type === "bulletin.etabli") {
    if (connu) return "Ce bulletin existe déjà";
    if ([...connus.values()].some((x) => !x.annule && x.b.mois === op.corps.mois)) return "Cette personne a déjà un bulletin pour ce mois";
    if (op.corps.avance > sommeDe(op.corps.lignes, "retenue")) return "L’avance dépasse les retenues du bulletin";
    try {
      const juste = calculDe(op.corps, op.corps.bareme);
      return CALCUL.every((c) => op.corps.calcul[c] === juste[c]) ? null : "Le calcul de ce bulletin n’est pas juste";
    } catch (erreur) {
      return (erreur as Error).message;
    }
  }
  if (!connu) return "Bulletin introuvable";
  if (connu.annule) return "Ce bulletin est annulé";
  if (connu.paye)
    return op.type === "bulletin.paye" ? "Ce bulletin est déjà payé" : "Ce bulletin est payé : corrigez sur la paie du mois suivant";
  if (
    op.type === "bulletin.paye" &&
    (op.corps.montant !== connu.b.calcul.net || op.corps.avance !== connu.b.avance || op.corps.mois !== connu.b.mois)
  )
    return "Le paiement ne correspond pas au bulletin";
  return null;
}

export const extensionPaie: Extension = {
  tables: {
    contrat: `personne_id TEXT PRIMARY KEY, embauche TEXT NOT NULL, corps TEXT NOT NULL, ${MAJ}`,
    bulletin: `id TEXT PRIMARY KEY, corps TEXT, mois TEXT, le INTEGER, annule TEXT, paye_le INTEGER, moyen TEXT`,
    versement: `id TEXT PRIMARY KEY, organisme TEXT NOT NULL, mois TEXT NOT NULL, montant INTEGER NOT NULL, moyen TEXT NOT NULL, le INTEGER NOT NULL`,
  },
  async appliquer(base, op) {
    switch (op.type) {
      case "contrat.enregistre":
        return ecrireFiche(base, "contrat", ["personne_id"], op, {
          personne_id: op.corps.personne.id,
          embauche: op.corps.embauche,
          corps: JSON.stringify(op.corps),
        });
      case "reglages.paie":
        return base.ecrire(`INSERT INTO reglage VALUES (?, 'paie', ?, ?)`, [op.id, JSON.stringify(op.corps), op.faiteLe]);
      case "bulletin.etabli":
        return completer(base, "bulletin", op.corps.bulletinId, { corps: JSON.stringify(op.corps), mois: op.corps.mois, le: op.faiteLe });
      case "bulletin.annule":
        return completer(base, "bulletin", op.corps.bulletinId, { annule: op.corps.raison });
      case "bulletin.paye": {
        const { bulletinId, personne, avance, moyen } = op.corps;
        await completer(base, "bulletin", bulletinId, { paye_le: op.faiteLe, moyen: MOYENS[moyen] });
        // L'avance n'est remboursée qu'au moment où le salaire est vraiment payé.
        if (avance > 0)
          await base.ecrire(`INSERT INTO retenue VALUES (?, ?, ?, ?, ?)`, [op.id, personne.id, personne.nom, avance, op.faiteLe]);
        return;
      }
      case "cotisations.versees": {
        const { organisme, mois, montant, moyen } = op.corps;
        return base.ecrire(`INSERT INTO versement VALUES (?, ?, ?, ?, ?, ?)`, [op.id, organisme, mois, montant, MOYENS[moyen], op.faiteLe]);
      }
    }
  },
  suite: (op) =>
    op.type === "bulletin.etabli" || op.type === "bulletin.annule" || op.type === "bulletin.paye"
      ? { prefixe: "bulletin.", champs: [[["personne", "id"], op.corps.personne.id]] }
      : null,
  controler: refusBulletin,
  numeroter: (op) => (op.type === "bulletin.etabli" ? ["compteur_bulletin", "B"] : null),
};

export interface Bulletin extends Omit<Etabli, "calcul"> {
  id: string;
  le: number;
  calcul: CalculBulletin;
  annule: string | null;
  payeLe: number | null;
  moyen: string | null;
}
export interface Paie {
  reglages: ReglagesPaie;
  contrats: Contrat[];
  bulletins: Bulletin[];
  versements: { organisme: "cnps" | "impot"; mois: string; montant: number; moyen: string; le: number }[];
}

export async function lirePaie(base: Base): Promise<Paie> {
  const bulletins = await base.lire<{
    id: string;
    corps: string;
    le: number;
    annule: string | null;
    payeLe: number | null;
    moyen: string | null;
  }>(`SELECT id, corps, le, annule, paye_le AS payeLe, moyen FROM bulletin WHERE corps IS NOT NULL ORDER BY mois DESC, le, id LIMIT 3000`);
  return {
    reglages: await lireReglage(base, "paie", REGLAGES_PAIE),
    contrats: (await base.lire<{ corps: string }>(`SELECT corps FROM contrat`)).map((c) => JSON.parse(c.corps) as Contrat),
    bulletins: bulletins.map(({ corps, ...b }) => ({ ...(JSON.parse(corps) as Omit<Bulletin, "id">), ...b })),
    versements: await base.lire(`SELECT organisme, mois, montant, moyen, le FROM versement ORDER BY le DESC, id DESC`),
  };
}

/** Ce que présences et congés disent du mois d'un salarié, en centièmes de jour. */
export function absencesDuMois(rh: Rh, contrat: Contrat, mois: string) {
  const [debut, fin] = [`${mois}-01`, finDeMois(mois)];
  const options = optionsDecompte(rh.reglages, debut, fin);
  const jours = joursEntre(debut, fin).filter((j) => jourDecompte(j, options));
  const horsContrat = jours.filter((j) => j < contrat.embauche || (contrat.fin && j > contrat.fin)).length * 100;
  const accordes = rh.conges.filter(
    (c) => c.demandeur.id === contrat.personne.id && c.statut === "accorde" && c.debut <= fin && c.fin >= debut,
  );
  const max = (a: string, b: string) => (a > b ? a : b);
  const min = (a: string, b: string) => (a < b ? a : b);
  const dans = (c: (typeof accordes)[number]) =>
    c.genre === "permission"
      ? dureeConge(c, rh.reglages)
      : joursDecomptes(max(max(c.debut, debut), contrat.embauche), min(min(c.fin, fin), contrat.fin ?? fin), options);
  const somme = (liste: typeof accordes) => liste.reduce((s, c) => s + dans(c), 0);
  const joursMois = jours.length * 100;
  return {
    joursMois,
    joursNonPayes: Math.min(joursMois, horsContrat + somme(accordes.filter(nonPaye))),
    congesPris: somme(accordes.filter((c) => joursPris(c, rh.reglages) > 0)),
  };
}

export const partsDe = (c: Pick<Contrat, "situation" | "enfants">) => partsFiscalesDe(c.situation, c.enfants);

/** Ce que l'entreprise doit verser pour un mois, bulletins annulés exclus. */
export function totauxPaie(bulletins: readonly Bulletin[]) {
  const vivants = bulletins.filter((b) => b.annule === null);
  const s = (f: (c: CalculBulletin) => number) => vivants.reduce((t, b) => t + f(b.calcul), 0);
  return {
    brut: s((c) => c.brut),
    net: s((c) => c.net),
    cout: s((c) => c.coutTotal),
    cnps: s((c) => c.cnpsSalarie + c.cmuSalarie + c.chargesPatronales),
    impot: s((c) => c.impot + c.taxesEmployeur),
  };
}
/** Le 15 du mois suivant. À confirmer selon l'effectif et le régime de l'entreprise. */
export const echeanceDeclarations = (mois: string) => {
  const [a, m] = [Number(mois.slice(0, 4)), Number(mois.slice(5, 7))];
  return new Date(Date.UTC(a, m, 15)).toISOString().slice(0, 10);
};

/** Le bulletin prêt à noter, rempli avec le contrat, les absences et les congés du mois. */
export function preparerBulletin(
  bulletinId: string,
  mois: string,
  contrat: Contrat,
  poste: string,
  rh: Rh,
  bareme: BaremePaie,
  lignes: LigneBulletin[],
  avance = 0,
): Corps<"bulletin.etabli"> {
  const absences = absencesDuMois(rh, contrat, mois);
  const toutes: LigneBulletin[] = avance > 0 ? [...lignes, { libelle: LIBELLE_AVANCE, montant: avance, nature: "retenue" }] : lignes;
  const base = {
    parts: partsDe(contrat),
    salaireBase: contrat.salaire,
    retenueAbsence: retenueAbsence(contrat.salaire, absences.joursNonPayes, absences.joursMois),
    lignes: toutes,
  };
  return {
    bulletinId,
    personne: contrat.personne,
    mois,
    poste,
    embauche: contrat.embauche,
    cnps: contrat.cnps,
    categorie: contrat.categorie,
    ...base,
    ...absences,
    soldeConges: rh.soldes[contrat.personne.id]?.solde ?? null,
    avance,
    bareme,
    calcul: calculDe(base, bareme),
  };
}
