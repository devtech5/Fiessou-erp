import { z } from "zod";

import { jourDe } from "../calendrier.ts";
import { id, jour, libelle, montant, MOYENS, numero } from "../champs.ts";
import type { Base } from "../depot.ts";
import type { Operation } from "../operations.ts";
import { ECART_CAISSE } from "./cloture.ts";
import { MOTIF_AVANCE } from "./entreprise.ts";
import { completer, type Extension } from "./extension.ts";
import { totaliserPiece } from "./factures.ts";
import { TRANSACTIONS, type GenreTransaction } from "./mobile.ts";
import { ORGANISMES } from "./paie.ts";
import { FAITES } from "./soldes.ts";
import { CLASSES_SYSCOHADA, PLAN_SYSCOHADA } from "./plan-comptable.ts";
import { rejouer, statutDe } from "./registres.ts";

/**
 * Les journaux comptables au format SYSCOHADA, repris de Holy Suite.
 *
 * Rien ne se ressaisit : ventes, factures, dépenses et mouvements de trésorerie
 * donnent leurs écritures à la lecture. Le comptable n'ajoute que les
 * opérations diverses, et une écriture passée se corrige par son inverse.
 */

export const JOURNAUX = {
  AC: "Achats",
  VE: "Ventes",
  CA: "Caisse",
  BQ: "Banque",
  MM: "Mobile money",
  OD: "Opérations diverses",
} as const;
export type Journal = keyof typeof JOURNAUX;

/** Les comptes des écritures automatiques. */
export const COMPTES = {
  clients: "4111",
  fournisseurs: "4011",
  ventes: "7011",
  services: "7061",
  commissions: "7072",
  achats: "6011",
  tvaCollectee: "4431",
  tvaDeductible: "4452",
  avances: "421",
  salaires: "6611",
  caisse: "5711",
  banque: "5211",
  mobileMoney: "551",
  virement: "585",
  associes: "462",
  aVentiler: "471",
} as const;

const compte = z.string().regex(/^[1-8]\d{1,9}$/, "Numéro de compte invalide");
const ligne = z
  .object({ compte, debit: montant, credit: montant })
  .refine((l) => l.debit > 0 !== l.credit > 0, "Une ligne porte un débit ou un crédit");
export type LigneCompte = z.infer<typeof ligne>;
const somme = (lignes: readonly LigneCompte[], sens: "debit" | "credit") => lignes.reduce((s, l) => s + l[sens], 0);
export const equilibree = (lignes: readonly LigneCompte[]) => somme(lignes, "debit") === somme(lignes, "credit");

export const corpsComptabilite = {
  "ecriture.passee": z
    .object({
      ecritureId: id,
      numero,
      jour,
      libelle,
      lignes: z.array(ligne).min(2).max(60),
      /** L'écriture diverse que celle-ci annule. */
      contrepasse: id.nullable().default(null),
    })
    .refine((e) => equilibree(e.lignes), "Le débit et le crédit ne sont pas égaux"),
} as const;
type Passee = z.output<(typeof corpsComptabilite)["ecriture.passee"]>;

export const inverser = (lignes: readonly LigneCompte[]): LigneCompte[] =>
  lignes.map((l) => ({ compte: l.compte, debit: l.credit, credit: l.debit }));

export const extensionComptabilite: Extension = {
  tables: { ecriture_diverse: `id TEXT PRIMARY KEY, corps TEXT NOT NULL, le INTEGER NOT NULL` },
  async appliquer(base, op) {
    if (op.type === "ecriture.passee")
      await completer(base, "ecriture_diverse", op.corps.ecritureId, { corps: JSON.stringify(op.corps), le: op.faiteLe });
  },
  suite(op) {
    if (op.type !== "ecriture.passee") return null;
    const { ecritureId, contrepasse } = op.corps;
    const champs: [readonly [string], string][] = [[["ecritureId"], ecritureId]];
    if (contrepasse) champs.push([["ecritureId"], contrepasse], [["contrepasse"], contrepasse]);
    return { prefixe: "ecriture.", champs };
  },
  controler(op, _, passees) {
    if (op.type !== "ecriture.passee") return null;
    const { ecritureId, contrepasse, lignes } = op.corps;
    const siennes = (passees as Operation[]).flatMap((p) => (p.type === "ecriture.passee" ? [p.corps] : []));
    if (siennes.some((p) => p.ecritureId === ecritureId)) return "Cette écriture existe déjà";
    if (!contrepasse) return null;
    const origine = siennes.find((p) => p.ecritureId === contrepasse);
    if (!origine) return "Écriture introuvable";
    if (siennes.some((p) => p.contrepasse === contrepasse)) return "Cette écriture est déjà contre-passée";
    const exacte = inverser(origine.lignes).every((l, i) => {
      const x = lignes[i];
      return x && x.compte === l.compte && x.debit === l.debit && x.credit === l.credit;
    });
    return exacte && lignes.length === origine.lignes.length ? null : "La contre-passation ne correspond pas à l’écriture";
  },
  numeroter: (op) => (op.type === "ecriture.passee" ? ["compteur_od", "OD"] : null),
};

/** Le compte de charge d'une dépense, d'après son motif. Ce qui n'est pas reconnu reste à ventiler. */
const PAR_MOTIF: Record<string, string> = {
  Marchandise: COMPTES.achats,
  Transport: "618",
  Loyer: "6222",
  "Électricité, eau": "605",
  Autre: "658",
  "Fournitures, petit matériel": "6055",
  Carburant: "6053",
  "Transport, taxi, livraison": "618",
  "Frais de mission": "6384",
  "Entretien, réparation": "624",
  "Crédit téléphone, internet": "628",
  "Réception, restauration": "6383",
  Divers: "658",
  Salaire: COMPTES.salaires,
  [ORGANISMES.cnps]: "6641",
  // Le salaire est passé pour le net versé : l'impôt retenu s'y ajoute donc en charge.
  [ORGANISMES.impot]: "6413",
  [MOTIF_AVANCE]: COMPTES.avances,
};
/** Le compte de charge d'une fiche réglée, d'après son registre. */
const PAR_REGISTRE: Record<string, string> = {
  factures_fournisseurs: COMPTES.fournisseurs,
  commissions: "6328",
  bons_paiement: "637",
  prestations: "621",
  perdiems: "6384",
  pleins: "6053",
  interventions: "624",
  charges_fixes: "658",
};
const PAR_CHARGE_FIXE: Record<string, string> = { loyer: "6222", abonnement: "628", facture: "605", assurance: "625" };
const treso = (moyen: string): { compte: string; journal: Journal } =>
  moyen === MOYENS.especes
    ? { compte: COMPTES.caisse, journal: "CA" }
    : moyen === MOYENS.banque
      ? { compte: COMPTES.banque, journal: "BQ" }
      : { compte: COMPTES.mobileMoney, journal: "MM" };

export interface EcritureComptable {
  id: string;
  jour: string;
  journal: Journal;
  piece: string;
  libelle: string;
  lignes: LigneCompte[];
  /** Une opération diverse, que l'on peut contre-passer. */
  diverse?: boolean;
  contrepassee?: boolean;
}

export type SourceComptable =
  | {
      genre: "ecriture";
      id: string;
      le: number;
      type: string;
      sens: string;
      motif: string | null;
      libelle: string;
      moyen: string;
      montant: number;
      registre: string | null;
      charge: string | null;
    }
  | {
      genre: "facture";
      id: string;
      le: number;
      annuleeLe: number | null;
      avoir: string | null;
      corps: { numero: string | null; client: { nom: string }; lignes: { prix: number; quantite: number }[]; remise: number; tva: number };
    }
  | { genre: "achat"; id: string; jour: string; piece: string; libelle: string; montant: number; tva: number }
  | { genre: "fonds"; id: string; le: number; de: string | null; vers: string | null; montant: number; motif: string }
  | { genre: "mobile"; id: string; le: number; libelle: string; compte: string; especes: number }
  | { genre: "retenue"; id: string; le: number; personne: string; montant: number }
  | { genre: "diverse"; id: string; corps: Passee };

const D = (c: string, montant: number): LigneCompte => ({ compte: c, debit: montant, credit: 0 });
const C = (c: string, montant: number): LigneCompte => ({ compte: c, debit: 0, credit: montant });
const utiles = (lignes: LigneCompte[]) => lignes.filter((l) => l.debit + l.credit > 0);

/** Une opération de l'entreprise en écritures à partie double. */
export function ecrituresDe(s: SourceComptable): EcritureComptable[] {
  switch (s.genre) {
    case "ecriture": {
      const { compte: t, journal } = treso(s.moyen);
      const base = { id: s.id, jour: jourDe(s.le), piece: "", libelle: s.libelle };
      // Une course, une livraison ou une location est un service, pas une marchandise.
      const produit = s.type === "fiche.encaissee" ? COMPTES.services : COMPTES.ventes;
      if (s.sens === "vente") return [{ ...base, journal, lignes: [D(t, s.montant), C(produit, s.montant)] }];
      if (s.sens === "commission") return [{ ...base, journal, lignes: [D(t, s.montant), C(COMPTES.commissions, s.montant)] }];
      if (s.sens === "reglement") return [{ ...base, journal, lignes: [D(t, s.montant), C(COMPTES.clients, s.montant)] }];
      if (s.sens === "credit") {
        // Une créance d'avant Fiessou n'est pas une vente d'ici : le comptable la ventile.
        const contre = s.type === "credit.repris" ? COMPTES.aVentiler : produit;
        return [
          { ...base, journal: s.type === "credit.repris" ? "OD" : "VE", lignes: [D(COMPTES.clients, s.montant), C(contre, s.montant)] },
        ];
      }
      const charge =
        (s.charge && PAR_CHARGE_FIXE[s.charge]) ||
        (s.registre && PAR_REGISTRE[s.registre]) ||
        PAR_MOTIF[s.motif ?? ""] ||
        COMPTES.aVentiler;
      return [{ ...base, journal, lignes: [D(charge, s.montant), C(t, s.montant)] }];
    }
    case "facture": {
      const { ht, taxe, total } = totaliserPiece(s.corps.lignes, s.corps.remise, s.corps.tva);
      const lignes = utiles([D(COMPTES.clients, total), C(COMPTES.ventes, ht), C(COMPTES.tvaCollectee, taxe)]);
      const vente: EcritureComptable = {
        id: s.id,
        jour: jourDe(s.le),
        journal: "VE",
        piece: s.corps.numero ?? "",
        libelle: `Facture, ${s.corps.client.nom}`,
        lignes,
      };
      if (s.annuleeLe === null) return [vente];
      const avoir = { ...vente, id: `${s.id}-avoir`, jour: jourDe(s.annuleeLe), piece: s.avoir ?? "" };
      return [vente, { ...avoir, libelle: `Avoir, ${s.corps.client.nom}`, lignes: inverser(lignes) }];
    }
    case "achat": {
      const { id, jour, piece, libelle } = s;
      const tva = Math.min(s.tva, s.montant);
      const lignes = utiles([D(COMPTES.achats, s.montant - tva), D(COMPTES.tvaDeductible, tva), C(COMPTES.fournisseurs, s.montant)]);
      return [{ id, jour, journal: "AC", piece, libelle, lignes }];
    }
    case "fonds": {
      const base = { jour: jourDe(s.le), piece: "", libelle: s.motif };
      const [de, vers] = [s.de && treso(s.de), s.vers && treso(s.vers)];
      const ecart = s.motif === ECART_CAISSE;
      // Un virement passe par le compte 585, qui se solde de lui-même.
      const contre =
        de && vers
          ? COMPTES.virement
          : ecart
            ? de
              ? "658"
              : "758"
            : s.motif === "Solde d’ouverture"
              ? COMPTES.aVentiler
              : COMPTES.associes;
      return [
        ...(de ? [{ ...base, id: `${s.id}-de`, journal: de.journal, lignes: [D(contre, s.montant), C(de.compte, s.montant)] }] : []),
        ...(vers
          ? [{ ...base, id: `${s.id}-vers`, journal: vers.journal, lignes: [D(vers.compte, s.montant), C(contre, s.montant)] }]
          : []),
      ];
    }
    case "mobile": {
      // L'argent du client change de place : ni produit, ni charge.
      const [recu, donne] = s.especes > 0 ? [COMPTES.caisse, treso(s.compte).compte] : [treso(s.compte).compte, COMPTES.caisse];
      const montant = Math.abs(s.especes);
      return [
        { id: s.id, jour: jourDe(s.le), journal: "MM", piece: "", libelle: s.libelle, lignes: [D(recu, montant), C(donne, montant)] },
      ];
    }
    case "retenue":
      return [
        {
          id: s.id,
          jour: jourDe(s.le),
          journal: "OD",
          piece: "",
          libelle: `Avance retenue sur salaire, ${s.personne}`,
          lignes: [D(COMPTES.salaires, s.montant), C(COMPTES.avances, s.montant)],
        },
      ];
    case "diverse":
      return [
        {
          id: s.id,
          jour: s.corps.jour,
          journal: "OD",
          piece: s.corps.numero ?? "",
          libelle: s.corps.libelle,
          lignes: s.corps.lignes,
          diverse: true,
        },
      ];
  }
}

export async function lireComptabilite(base: Base): Promise<EcritureComptable[]> {
  const sources: SourceComptable[] = [];
  // Les factures passent à part, avec leur TVA.
  for (const e of await base.lire<Extract<SourceComptable, { genre: "ecriture" }> & { ficheId: string | null }>(
    `SELECT 'ecriture' AS genre, e.id, e.le, o.type, e.genre AS sens, e.motif, e.libelle, e.moyen, e.montant,
            json_extract(o.corps, '$.registre') AS registre, json_extract(o.corps, '$.ficheId') AS ficheId, NULL AS charge
     FROM ecriture e JOIN operation o ON o.id = e.id WHERE o.type NOT IN ('piece.emise', 'piece.annulee')`,
  ))
    sources.push(e);
  for (const f of await base.lire<{ id: string; le: number; annuleeLe: number | null; avoir: string | null; corps: string }>(
    `SELECT id, le, annulee_le AS annuleeLe, avoir, corps FROM piece WHERE json_extract(corps, '$.genre') = 'facture'`,
  ))
    sources.push({ genre: "facture", ...f, corps: JSON.parse(f.corps) });
  const operations = await base.lire<{ id: string; type: string; corps: string; faiteLe: number }>(
    `SELECT id, type, corps, faite_le AS faiteLe FROM operation WHERE type LIKE 'fiche.%' AND type NOT IN ('fiche.photo', 'fiche.fichier') AND refus IS NULL
       AND json_extract(corps, '$.registre') IN ('factures_fournisseurs', 'charges_fixes') ORDER BY faite_le, id`,
  );
  const charges = new Map<string, string>();
  for (const f of rejouer(operations.map((o) => ({ ...o, corps: JSON.parse(o.corps) })))) {
    if (f.registre === "charges_fixes") charges.set(f.id, String(f.valeurs.genre));
    else if (statutDe(f)?.clos !== "mal")
      sources.push({
        genre: "achat",
        id: f.id,
        jour: String(f.valeurs.date),
        piece: String(f.valeurs.reference ?? ""),
        libelle: `Facture fournisseur, ${(f.valeurs.fournisseur as { nom: string } | null)?.nom ?? ""}`,
        montant: Number(f.valeurs.montant),
        tva: Number(f.valeurs.tva ?? 0),
      });
  }
  for (const s of sources) if (s.genre === "ecriture") s.charge = charges.get((s as { ficheId?: string | null }).ficheId ?? "") ?? null;
  for (const f of await base.lire<Omit<Extract<SourceComptable, { genre: "fonds" }>, "genre">>(`SELECT * FROM fonds`))
    sources.push({ genre: "fonds", ...f });
  for (const t of await base.lire<{ id: string; le: number; genre: GenreTransaction; compte: string; especes: number }>(
    `SELECT t.id, t.le, t.genre, t.compte, t.especes FROM ${FAITES}`,
  ))
    sources.push({
      genre: "mobile",
      id: t.id,
      le: t.le,
      libelle: `${TRANSACTIONS[t.genre].nom}, ${t.compte}`,
      compte: t.compte,
      especes: t.especes,
    });
  for (const r of await base.lire<Omit<Extract<SourceComptable, { genre: "retenue" }>, "genre">>(
    `SELECT id, le, personne, montant FROM retenue`,
  ))
    sources.push({ genre: "retenue", ...r });
  const diverses = (await base.lire<{ id: string; corps: string }>(`SELECT id, corps FROM ecriture_diverse`)).map((d) => ({
    id: d.id,
    corps: JSON.parse(d.corps) as Passee,
  }));
  for (const d of diverses) sources.push({ genre: "diverse", ...d });
  const annulees = new Set(diverses.map((d) => d.corps.contrepasse));
  return sources
    .flatMap(ecrituresDe)
    .map((e) => (e.diverse && annulees.has(e.id) ? { ...e, contrepassee: true } : e))
    .sort((a, b) => a.jour.localeCompare(b.jour) || a.id.localeCompare(b.id));
}

const NOMS = new Map(PLAN_SYSCOHADA);
/** Le libellé d'un compte ; un sous-compte prend celui de son compte. */
export function nomCompte(numero: string): string {
  for (let n = numero; n.length >= 2; n = n.slice(0, -1)) if (NOMS.has(n)) return NOMS.get(n)!;
  return CLASSES_SYSCOHADA[numero[0]!] ?? "";
}

export interface LigneBalance {
  compte: string;
  /** Solde avant la période : positif, il est débiteur. */
  ouverture: number;
  debit: number;
  credit: number;
  solde: number;
}
/** Charges et produits repartent de zéro au 1er janvier ; les autres comptes reportent leur solde. */
export function balance(ecritures: readonly EcritureComptable[], debut: string, fin: string): LigneBalance[] {
  const comptes = new Map<string, LigneBalance>();
  const exercice = `${debut.slice(0, 4)}-01-01`;
  for (const e of ecritures) {
    if (e.jour > fin) continue;
    for (const l of e.lignes) {
      if (/^[678]/.test(l.compte) && e.jour < exercice) continue;
      const b = comptes.get(l.compte) ?? { compte: l.compte, ouverture: 0, debit: 0, credit: 0, solde: 0 };
      if (e.jour < debut) b.ouverture += l.debit - l.credit;
      else {
        b.debit += l.debit;
        b.credit += l.credit;
      }
      b.solde = b.ouverture + b.debit - b.credit;
      comptes.set(l.compte, b);
    }
  }
  return [...comptes.values()]
    .filter((b) => b.ouverture !== 0 || b.debit !== 0 || b.credit !== 0)
    .sort((a, b) => a.compte.localeCompare(b.compte));
}

/** Produits moins charges, sur les mouvements de la période. */
export function resultat(lignes: readonly LigneBalance[]) {
  let [produits, charges] = [0, 0];
  for (const l of lignes) {
    const net = l.debit - l.credit;
    const produit = l.compte[0] === "7" || (l.compte[0] === "8" && Number(l.compte[1]) % 2 === 0);
    if (produit) produits -= net;
    else if (/^[68]/.test(l.compte)) charges += net;
  }
  return { produits, charges, resultat: produits - charges };
}
