import { z } from "zod";

import { formaterF } from "./argent.ts";
import type { Entreprise, Metier, Taille } from "./profil.ts";

/** Une licence ouvre une seule activité, pour 1, 6 ou 12 mois. */
export const DUREES = { 1: "1 mois", 6: "6 mois", 12: "1 an" } as const;
export type Duree = keyof typeof DUREES;
export const schemaDuree = z.union([z.literal(1), z.literal(6), z.literal(12)]);

const JOUR = 86_400_000;
/** Après la fin, on enregistre encore pendant ce délai ; ensuite, on lit seulement. */
export const JOURS_DE_GRACE = 7;
/** Jours avant la fin où le propriétaire est prévenu. */
export const RAPPELS = [30, 10, 3] as const;

const RANG: Record<Taille, number> = { solo: 0, equipe: 1, entreprise: 2 };
export const plusGrande = (a: Taille, b: Taille) => RANG[a] > RANG[b];

/* ---------- L'offre : elle se modifie dans l'administration, pas ici. ---------- */

const prix = z.int().min(0).max(100_000_000);
const formule = z
  .object({
    parMois: prix.min(1),
    /** Utilisateurs compris dans le prix, propriétaire compté. */
    inclus: z.int().min(1).max(10_000),
    /** Au-delà, il faut une formule plus grande. Null : pas de limite. */
    plafond: z.int().min(1).max(100_000).nullable(),
  })
  .refine((f) => f.plafond === null || f.plafond >= f.inclus, "Le plafond ne peut pas être plus petit que le nombre inclus");
const taille = z.enum(["solo", "equipe", "entreprise"]);

export const schemaOffre = z
  .object({
    formules: z.object({ solo: formule, equipe: formule, entreprise: formule }),
    /** Ce que coûte chaque durée, en dixièmes de mois : 55 veut dire cinq mois et demi. */
    dixiemes: z.object({ 1: z.int().min(1).max(10), 6: z.int().min(1).max(60), 12: z.int().min(1).max(120) }),
    acces: z.array(z.object({ nombre: z.int().min(1).max(1000), parMois: prix, formules: z.array(taille).min(1) })).max(10),
  })
  .refine((o) => o.acces.some((a) => a.nombre === 1 && a.formules.length === 3), "Il faut un prix pour un seul utilisateur, dans chaque formule");
export type Offre = z.infer<typeof schemaOffre>;

/** Prix fixés par Michael le 27 décembre 2026. */
export const OFFRE_DE_DEPART: Offre = {
  formules: {
    solo: { parMois: 15_000, inclus: 3, plafond: 5 },
    equipe: { parMois: 35_000, inclus: 10, plafond: 15 },
    entreprise: { parMois: 50_000, inclus: 25, plafond: null },
  },
  dixiemes: { 1: 10, 6: 55, 12: 100 },
  acces: [
    { nombre: 1, parMois: 2_500, formules: ["solo", "equipe", "entreprise"] },
    { nombre: 5, parMois: 10_000, formules: ["equipe", "entreprise"] },
    { nombre: 20, parMois: 30_000, formules: ["entreprise"] },
  ],
};

const surDuree = (o: Offre, parMois: number, mois: Duree) => Math.ceil((parMois * o.dixiemes[mois]) / 10);

/** Le prix mensuel le plus bas pour ce nombre exact d'utilisateurs en plus. */
export function accesParMois(o: Offre, t: Taille, nombre: number): number {
  const lots = o.acces.filter((a) => a.formules.includes(t));
  const meilleur = [0];
  for (let n = 1; n <= nombre; n++)
    meilleur[n] = Math.min(...lots.filter((l) => l.nombre <= n).map((l) => meilleur[n - l.nombre]! + l.parMois));
  return meilleur[nombre]!;
}

export const prixLicence = (o: Offre, t: Taille, mois: Duree, plus = 0) =>
  surDuree(o, o.formules[t].parMois + accesParMois(o, t, plus), mois);

/** Rend la raison du refus, ou null si la formule accepte ce nombre d'utilisateurs en plus. */
export function refusAcces(o: Offre, t: Taille, plus: number): string | null {
  const { inclus, plafond } = o.formules[t];
  return plafond !== null && inclus + plus > plafond ? `Cette formule va jusqu’à ${plafond} utilisateurs. Au-delà, choisissez une formule plus grande.` : null;
}

/* ---------- Les périodes : elles se suivent sans trou, chacune avec sa formule. ---------- */

export interface Periode {
  taille: Taille;
  mois: Duree;
  /** Utilisateurs compris dans la formule le jour de l'achat : un changement d'offre ne retire rien à un client. */
  inclus: number;
  plus: number;
  debut: number;
  fin: number;
}

/** Le même jour, `mois` plus tard ; le 31 devient le dernier jour d'un mois plus court. */
export function ajouterMois(depuis: number, mois: number): number {
  const d = new Date(depuis);
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + mois);
  d.setUTCDate(Math.min(jour, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}

export type EtatLicence = "aucune" | "active" | "grace" | "lecture";

/** Les périodes sont rangées de la plus ancienne à la plus récente. */
export function lireLicence(periodes: readonly Periode[], maintenant: number) {
  const derniere = periodes.at(-1);
  if (!derniere) return { etat: "aucune" as EtatLicence, periode: null, fin: null, jusqua: null, jours: 0 };
  const periode = periodes.findLast((p) => p.debut <= maintenant) ?? periodes[0]!;
  const { fin } = derniere;
  const jusqua = fin + JOURS_DE_GRACE * JOUR;
  const etat: EtatLicence = maintenant < fin ? "active" : maintenant < jusqua ? "grace" : "lecture";
  return { etat, periode, fin, jusqua, jours: Math.max(0, Math.ceil((fin - maintenant) / JOUR)) };
}

/** La durée commence à l'activation. Les jours restants d'une licence en cours sont gardés. */
export function prolonger(periodes: readonly Periode[], achat: Pick<Periode, "taille" | "mois" | "inclus" | "plus">, maintenant: number): Periode {
  const debut = Math.max(maintenant, periodes.at(-1)?.fin ?? 0);
  return { ...achat, debut, fin: ajouterMois(debut, achat.mois) };
}

/** En jours entiers : le prix affiché reste le même toute la journée. */
const enJours = (duree: number) => Math.ceil(duree / JOUR);
const prorata = (montant: number, p: Periode, maintenant: number) => {
  const reste = Math.max(0, enJours(p.fin - Math.max(p.debut, maintenant)));
  return Math.ceil((montant * reste) / enJours(p.fin - p.debut));
};

/** Passer à une formule plus grande : la différence, pour les jours qui restent. */
export function prixChangement(o: Offre, periodes: readonly Periode[], vers: Taille, maintenant: number): number {
  let total = 0;
  for (const p of periodes)
    if (plusGrande(vers, p.taille))
      total += prorata(Math.max(0, surDuree(o, o.formules[vers].parMois, p.mois) - surDuree(o, o.formules[p.taille].parMois, p.mois)), p, maintenant);
  return total;
}

/** Des utilisateurs en plus, pour les jours qui restent. */
export function prixAcces(o: Offre, periodes: readonly Periode[], nombre: number, maintenant: number): number {
  let total = 0;
  for (const p of periodes) total += prorata(surDuree(o, accesParMois(o, p.taille, nombre), p.mois), p, maintenant);
  return total;
}

/* ---------- Ce que l'application sait de la licence. ---------- */

/** Reçu par chaque appareil, même celui d'un vendeur : jusqu'à quand il peut enregistrer. */
export interface LicenceActivite {
  /** Null : aucune licence n'a encore été activée. */
  jusqua: number | null;
  /** Fin de la licence, pour le propriétaire seulement. */
  fin?: number | null;
}

/** Sans information de licence (démonstration, ancien appareil), rien n'est fermé. */
export const licenceOuverte = (e: Pick<Entreprise, "licence">, maintenant: number) =>
  !e.licence || (e.licence.jusqua !== null && maintenant < e.licence.jusqua);

export function refusLicence(e: Pick<Entreprise, "licence" | "role">, maintenant: number): string | null {
  if (licenceOuverte(e, maintenant)) return null;
  if (e.role !== "proprietaire") return "L’enregistrement est en pause. Prévenez le propriétaire de l’activité.";
  return e.licence!.jusqua === null
    ? "Choisissez votre formule pour commencer à enregistrer."
    : "Votre licence est terminée. Prolongez-la pour enregistrer de nouveau.";
}

/* ---------- Commandes ---------- */

export const PAIEMENTS = {
  wave: "Wave",
  orange: "Orange Money",
  mtn: "MTN MoMo",
  moov: "Moov Money",
  especes: "Espèces",
  virement: "Virement",
} as const;
export type Paiement = keyof typeof PAIEMENTS;
/** Fiessou vérifie lui-même que cet argent est arrivé. */
export const aVerifier = (p: Paiement) => p === "especes" || p === "virement";

export const schemaAchat = z.discriminatedUnion("genre", [
  z.object({ genre: z.literal("licence"), taille, mois: schemaDuree, plus: z.int().min(0).max(1000).default(0) }),
  z.object({ genre: z.literal("formule"), taille }),
  z.object({ genre: z.literal("acces"), nombre: z.int().min(1).max(1000) }),
]);
export type Achat = z.infer<typeof schemaAchat>;
export const schemaCommande = z.object({
  id: z.uuid(),
  achat: schemaAchat,
  paiement: z.enum(Object.keys(PAIEMENTS) as [Paiement, ...Paiement[]]),
  /** Le prix que l'écran a montré : s'il a changé entre-temps, le client doit le revoir. */
  montant: z.int().min(0),
});
export type NouvelleCommande = z.input<typeof schemaCommande>;

export type StatutCommande = "attente" | "payee" | "annulee";
export interface Commande {
  id: string;
  /** Ce que le client cite quand il paie : C-1042. */
  reference: string;
  achat: Achat;
  paiement: Paiement;
  montant: number;
  statut: StatutCommande;
  creeLe: number;
  payeeLe: number | null;
  /** Le code de licence, une fois l'argent reçu. */
  code: string | null;
  activeeLe: number | null;
}

export interface MaLicence {
  offre: Offre;
  periodes: Periode[];
  /** Personnes qui ouvrent l'application dans cette activité, propriétaire compté. */
  utilisateurs: number;
  commandes: Commande[];
  /** Le mobile money n'est pas encore relié : le paiement se simule. */
  essai: boolean;
}

export interface CommandeAdmin extends Commande {
  client: string;
  contact: string;
  activite: string;
}
export interface Administration {
  offre: Offre;
  commandes: CommandeAdmin[];
}

const NOMS: Record<Taille, string> = { solo: "Solo", equipe: "Équipe", entreprise: "Entreprise" };
export function nomAchat(a: Achat): string {
  if (a.genre === "formule") return `Passage à la formule ${NOMS[a.taille]}`;
  if (a.genre === "acces") return `${a.nombre} utilisateur${a.nombre > 1 ? "s" : ""} en plus`;
  return `${NOMS[a.taille]}, ${DUREES[a.mois]}${a.plus ? `, ${a.plus} utilisateur${a.plus > 1 ? "s" : ""} en plus` : ""}`;
}
export const decrireCommande = (c: Pick<Commande, "achat" | "montant">) => `${nomAchat(c.achat)} : ${formaterF(c.montant)}`;

/* ---------- Le code : FIES-BTE12-7KQ4M-9TX2U ---------- */

/** Sans 0 ni O, 1, I ni L, 5 ni S, qui se ressemblent. */
export const SIGNES = "ABCDEFGHJKMNPQRTUVWXYZ2346789";
export const SIGNES_AU_HASARD = 9;
const LONGUEUR = 19;
const PAR_METIER: Record<Metier, string> = {
  boutique: "BT",
  mobile: "MM",
  restaurant: "RE",
  hotel: "HO",
  medical: "MD",
  transport: "VT",
  construction: "CS",
  communication: "CM",
  distribution: "DI",
  bureau: "BU",
};
const PAR_TAILLE: Record<Taille, string> = { solo: "S", equipe: "E", entreprise: "G" };

/** Attrape une faute de frappe sans Internet. Elle ne protège de rien : seul le serveur dit ce qu'un code ouvre. */
function signeDeControle(debut: string): string {
  let somme = 0;
  [...debut].forEach((c, i) => {
    const rang = SIGNES.indexOf(c);
    somme += ((i % 28) + 1) * (rang >= 0 ? rang : c.charCodeAt(0) % 29);
  });
  return SIGNES[somme % 29]!;
}

export function composerCode(metier: Metier, t: Taille, mois: Duree, hasard: string): string {
  const debut = `FIES${PAR_METIER[metier]}${PAR_TAILLE[t]}${String(mois).padStart(2, "0")}${hasard}`;
  return debut + signeDeControle(debut);
}
export const ecrireCodeLicence = (c: string) => [c.slice(0, 4), c.slice(4, 9), c.slice(9, 14), c.slice(14)].filter(Boolean).join("-");

/** Rend le code sans espaces ni tirets, ou ce qui ne va pas. */
export function lireCodeLicence(saisie: string): { code: string } | { erreur: string } {
  const code = saisie.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) return { erreur: "Tapez le code reçu par e-mail." };
  if (code.length !== LONGUEUR) return { erreur: `Un code a ${LONGUEUR} signes. Vous en avez tapé ${code.length}.` };
  if (!code.startsWith("FIES") || signeDeControle(code.slice(0, -1)) !== code.at(-1))
    return { erreur: "Il y a une faute de frappe dans ce code. Comparez-le avec votre e-mail." };
  return { code };
}
