import { z } from "zod";

import type { Metier } from "./profil.ts";
import { schemaNumero, schemaTelephone } from "./telephone.ts";

/**
 * L'annuaire public : la page de chaque entreprise, la recherche par ville et
 * par secteur, et la demande de devis.
 *
 * Sans compte, on voit la bannière, le logo, le nom, le secteur, la ville et
 * les horaires. Les coordonnées et les services s'ouvrent après inscription :
 * c'est le serveur qui les retient, jamais seulement l'écran.
 */

/** Les entreprises d'abord, par secteur. */
export const SECTEURS = {
  btp: "BTP et construction",
  sante: "Santé et matériel médical",
  distribution: "Distribution et gros",
  informatique: "Informatique et digital",
  communication: "Communication et marketing",
  logistique: "Transport et logistique",
  securite: "Nettoyage et sécurité",
  conseil: "Comptabilité et conseil",
  agriculture: "Agriculture et agro-industrie",
} as const;
export type Secteur = keyof typeof SECTEURS;

/** Puis les commerces et les services de tous les jours. */
export const COMMERCES = {
  maquis: "Maquis",
  restaurant: "Restaurants",
  boutique: "Boutiques",
  magasin: "Magasins",
  hotel: "Hôtels",
  residence: "Résidences",
  bar: "Bars",
  livreur: "Livreurs",
  demenageur: "Déménageurs",
  vtc: "VTC",
} as const;
export type Commerce = keyof typeof COMMERCES;

export type Rubrique = Secteur | Commerce;
export const RUBRIQUES_ANNUAIRE: Record<Rubrique, string> = { ...SECTEURS, ...COMMERCES };
export const estSecteur = (r: Rubrique): r is Secteur => r in SECTEURS;

/** Ce que la première page propose, d'après le métier choisi à la création. */
export const RUBRIQUE_DU_METIER: Record<Metier, Rubrique> = {
  boutique: "boutique",
  mobile: "boutique",
  restaurant: "restaurant",
  hotel: "hotel",
  medical: "sante",
  transport: "logistique",
  construction: "btp",
  communication: "communication",
  distribution: "distribution",
  bureau: "conseil",
};

export const ABIDJAN = "Abidjan";
export const COMMUNES = [
  "Abobo",
  "Adjamé",
  "Attécoubé",
  "Cocody",
  "Koumassi",
  "Marcory",
  "Plateau",
  "Port-Bouët",
  "Treichville",
  "Yopougon",
] as const;
/** Latitude et longitude, pour le plan du pays. */
export const VILLES = {
  Abidjan: [5.35, -4.02],
  Abengourou: [6.73, -3.5],
  Bondoukou: [8.04, -2.8],
  Bouaké: [7.69, -5.03],
  Daloa: [6.88, -6.45],
  Divo: [5.84, -5.36],
  Gagnoa: [6.13, -5.95],
  "Grand-Bassam": [5.21, -3.74],
  Korhogo: [9.46, -5.63],
  Man: [7.41, -7.55],
  Odienné: [9.51, -7.56],
  "San-Pédro": [4.75, -6.64],
  Yamoussoukro: [6.82, -5.28],
} as const;
export type Ville = keyof typeof VILLES;
export type Commune = (typeof COMMUNES)[number];
/** Une ville, ou une commune d'Abidjan. */
export type Lieu = Ville | Commune;
export const estCommune = (l: string): l is Commune => (COMMUNES as readonly string[]).includes(l);
/** « au Plateau », mais « à Cocody ». */
export const aLieu = (l: Lieu | null) => (l === null ? "en Côte d’Ivoire" : l === "Plateau" ? "au Plateau" : `à ${l}`);
export const nomLieu = ({ ville, commune }: { ville: Ville; commune: Commune | null }) => commune ?? ville;

/* ---------- Les horaires ---------- */

export const JOUR_ENTIER = 1440;
/** Du lundi au dimanche. Ouverture et fermeture en minutes ; au-delà de 1440, on ferme après minuit. Null : fermé. */
export type Plage = readonly [de: number, a: number];
export type Horaires = readonly (Plage | null)[];
export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const;

export const schemaHoraires = z
  .array(
    z
      .tuple([z.int().min(0).max(JOUR_ENTIER - 1), z.int().min(1).max(2 * JOUR_ENTIER - 1)])
      .refine(([de, a]) => a > de && a - de <= JOUR_ENTIER, "Horaires impossibles")
      .nullable(),
  )
  .length(7);

/** « 08:00 » et « 02:00 » donnent 480 et 1560 : on ferme le lendemain. Deux heures égales : jour et nuit. */
export function lirePlage(de: string, a: string): Plage | null {
  const minutes = (t: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
  const [d, f] = [minutes(de), minutes(a)];
  if (d === null || f === null) return null;
  return d === f ? [0, JOUR_ENTIER] : [d, f > d ? f : f + JOUR_ENTIER];
}
const deux = (n: number) => String(n).padStart(2, "0");
/** Pour un champ d'heure : 1560 donne « 02:00 ». */
export const heureChamp = (m: number) => `${deux(Math.floor(m / 60) % 24)}:${deux(m % 60)}`;
/** Pour lire : 1050 donne « 17 h 30 ». */
export const heureDite = (m: number) => (m % JOUR_ENTIER === 0 ? "minuit" : `${Math.floor(m / 60) % 24} h${m % 60 ? ` ${deux(m % 60)}` : ""}`);
const entiere = ([de, a]: Plage) => a - de >= JOUR_ENTIER;
export const plageDite = (p: Plage | null) => (p === null ? "Fermé" : entiere(p) ? "Jour et nuit" : `${heureDite(p[0])} à ${heureDite(p[1])}`);

export interface Ouverture {
  ouvert: boolean;
  texte: string;
}
/** Ouvert ou non à cet instant. La Côte d'Ivoire vit à l'heure UTC, toute l'année. */
export function ouverture(h: Horaires | null, instant: number): Ouverture | null {
  if (!h) return null;
  const d = new Date(instant);
  const [jour, minute] = [(d.getUTCDay() + 6) % 7, d.getUTCHours() * 60 + d.getUTCMinutes()];
  if (h.every((p) => p && entiere(p))) return { ouvert: true, texte: "Ouvert jour et nuit" };
  // La soirée d'hier peut courir encore.
  for (const [recul, p] of [h[jour], h[(jour + 6) % 7]].entries()) {
    const t = minute + recul * JOUR_ENTIER;
    if (p && t >= p[0] && t < p[1]) return { ouvert: true, texte: entiere(p) ? "Ouvert maintenant" : `Ouvert jusqu’à ${heureDite(p[1])}` };
  }
  for (let dans = 0; dans <= 7; dans++) {
    const rang = (jour + dans) % 7;
    const p = h[rang];
    if (!p || (dans === 0 && p[0] <= minute)) continue;
    const quand = dans === 0 ? "" : dans === 1 ? "demain " : `${JOURS[rang]!.toLowerCase()} `;
    return { ouvert: false, texte: `Fermé, ouvre ${quand}à ${heureDite(p[0])}` };
  }
  return { ouvert: false, texte: "Fermé" };
}
/** Un lieu de nuit reste ouvert après minuit, au moins un jour par semaine. */
export const ouvreLaNuit = (h: Horaires | null) => !!h?.some((p) => p && (p[1] > JOUR_ENTIER || entiere(p)));

/* ---------- La page d'une entreprise ---------- */

const court = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable();

export const SERVICES_MAX = 20;
export const schemaService = z.object({ nom: z.string().trim().min(1).max(80), detail: z.string().trim().max(160).default("") });
export type Service = z.output<typeof schemaService>;

/** Seulement http et https : une adresse « javascript: » s'exécuterait chez le visiteur. */
const schemaSite = z
  .string()
  .trim()
  .max(200)
  .transform((v) => (v && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? `https://${v}` : v) || null)
  .refine((v) => v === null || (/^https?:\/\//i.test(v) && URL.canParse(v)), "Cette adresse de site n’est pas valable")
  .nullable();

export const schemaPage = z
  .object({
    publiee: z.boolean(),
    rubrique: z.enum(Object.keys(RUBRIQUES_ANNUAIRE) as [Rubrique, ...Rubrique[]]),
    ville: z.enum(Object.keys(VILLES) as [Ville, ...Ville[]]),
    commune: z.enum(COMMUNES).nullable(),
    presentation: z.string().trim().max(600),
    services: z.array(schemaService).max(SERVICES_MAX),
    telephone: schemaNumero.nullable(),
    whatsapp: schemaTelephone.nullable(),
    email: z.email("Cette adresse e-mail n’est pas valable").max(160).nullable(),
    site: schemaSite,
    adresse: court(160),
    /** « Derrière la pharmacie » : ici, un repère vaut mieux qu'un numéro de rue. */
    repere: court(160),
    position: z.object({ latitude: z.number().min(4).max(11), longitude: z.number().min(-9).max(-2) }).nullable(),
    horaires: schemaHoraires.nullable(),
  })
  .refine((p) => (p.ville === ABIDJAN) === (p.commune !== null), { error: "Choisissez la commune d’Abidjan", path: ["commune"] })
  .refine((p) => !p.publiee || p.telephone !== null || p.email !== null, {
    error: "Donnez un numéro ou un e-mail : une page publiée doit permettre de vous joindre",
    path: ["telephone"],
  });
export type Page = z.output<typeof schemaPage>;

/** Ce que tout le monde voit, sans compte. */
export interface Carte {
  id: string;
  nom: string;
  slogan: string | null;
  couleur: string | null;
  /** Version du logo, pour /api/annuaire/:id/logo. */
  logo: string | null;
  rubrique: Rubrique;
  ville: Ville;
  commune: Commune | null;
  horaires: Horaires | null;
}
/** Qui regarde : pour l'en-tête et la barre du bas. */
export interface Visiteur {
  acces: Acces;
  nom: string | null;
}
/** Ce qui s'ouvre après inscription. */
export type Details = Pick<Page, "presentation" | "services" | "telephone" | "whatsapp" | "email" | "site" | "adresse" | "repere" | "position">;
/** Où en est le visiteur : sans compte, compte à finir de vérifier, ou ouvert. */
export type Acces = "ferme" | "a-verifier" | "ouvert";
export interface FicheAnnuaire {
  carte: Carte;
  acces: Acces;
  details: Details | null;
}

/* ---------- La recherche ---------- */

export const HEURES = ["maintenant", "nuit"] as const;
/** Toutes les entreprises, ou tous les commerces et services. */
export const GROUPES_ANNUAIRE = ["entreprises", "commerces"] as const;
export type Groupe = (typeof GROUPES_ANNUAIRE)[number];
const estGroupe = (r: string): r is Groupe => (GROUPES_ANNUAIRE as readonly string[]).includes(r);
const groupeDe = (r: Rubrique): Groupe => (estSecteur(r) ? "entreprises" : "commerces");
export interface Filtre {
  q: string;
  /** Une rubrique, ou un des deux groupes. */
  rubrique: Rubrique | Groupe | null;
  lieu: Lieu | null;
  heure: (typeof HEURES)[number] | null;
}
export const SANS_FILTRE: Filtre = { q: "", rubrique: null, lieu: null, heure: null };

/** L'adresse d'une recherche se partage et se relit. Ce qui n'existe pas est ignoré. */
export function lireFiltre(p: URLSearchParams): Filtre {
  const [rubrique, lieu, heure] = [p.get("secteur") ?? "", p.get("ville") ?? "", p.get("heure") ?? ""];
  return {
    q: (p.get("q") ?? "").trim().slice(0, 80),
    rubrique: estGroupe(rubrique) || Object.hasOwn(RUBRIQUES_ANNUAIRE, rubrique) ? (rubrique as Rubrique | Groupe) : null,
    lieu: estCommune(lieu) || Object.hasOwn(VILLES, lieu) ? (lieu as Lieu) : null,
    heure: HEURES.find((h) => h === heure) ?? null,
  };
}
export function ecrireFiltre(f: Partial<Filtre>): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.rubrique) p.set("secteur", f.rubrique);
  if (f.lieu) p.set("ville", f.lieu);
  if (f.heure) p.set("heure", f.heure);
  return p.size > 0 ? `?${p}` : "";
}

/** Une fiche et les mots où chercher, services compris : on cherche aussi « un climatiseur ». */
export type Cherchable = Carte & { mots: string };
const simple = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export interface Resultat {
  total: number;
  cartes: Carte[];
  /** Pour chaque rubrique, le nombre de réponses si on la choisissait. */
  parRubrique: Partial<Record<Rubrique, number>>;
  /** Pour chaque ville et chaque commune, de même. */
  parLieu: Partial<Record<Lieu, number>>;
}
export const PAR_PAGE = 60;

export function chercher(fiches: readonly Cherchable[], f: Filtre, instant: number): Resultat {
  const mots = simple(f.q).split(/\s+/).filter(Boolean);
  const [parRubrique, parLieu]: [Resultat["parRubrique"], Resultat["parLieu"]] = [{}, {}];
  const cartes: Carte[] = [];
  for (const { mots: texte, ...c } of fiches) {
    const foin = simple(`${c.nom} ${c.slogan ?? ""} ${RUBRIQUES_ANNUAIRE[c.rubrique]} ${c.ville} ${c.commune ?? ""} ${texte}`);
    if (!mots.every((m) => foin.includes(m))) continue;
    if (f.heure === "nuit" ? !ouvreLaNuit(c.horaires) : f.heure && !ouverture(c.horaires, instant)?.ouvert) continue;
    const ici = !f.lieu || f.lieu === c.ville || f.lieu === c.commune;
    const bonne = !f.rubrique || f.rubrique === c.rubrique || f.rubrique === groupeDe(c.rubrique);
    if (ici) parRubrique[c.rubrique] = (parRubrique[c.rubrique] ?? 0) + 1;
    if (bonne) for (const l of new Set<Lieu>([c.ville, nomLieu(c)])) parLieu[l] = (parLieu[l] ?? 0) + 1;
    if (ici && bonne) cartes.push(c);
  }
  // Les entreprises d'abord, puis les commerces ; dans chaque groupe, par nom.
  cartes.sort((a, b) => Number(estSecteur(b.rubrique)) - Number(estSecteur(a.rubrique)) || a.nom.localeCompare(b.nom, "fr"));
  return { total: cartes.length, cartes: cartes.slice(0, PAR_PAGE), parRubrique, parLieu };
}

/* ---------- La demande de devis ---------- */

export const STATUTS_DEVIS = {
  attente: "En attente",
  acceptee: "Acceptée",
  refusee: "Refusée",
  annulee: "Annulée",
  terminee: "Terminée",
} as const;
export type StatutDevis = keyof typeof STATUTS_DEVIS;
export const GESTES_DEVIS = ["accepter", "refuser", "terminer"] as const;
export type GesteDevis = (typeof GESTES_DEVIS)[number];
/** L'entreprise répond une seule fois ; seul un travail accepté se termine. */
export const SUITE_DEVIS: Record<GesteDevis | "annuler", { de: StatutDevis; vers: StatutDevis }> = {
  accepter: { de: "attente", vers: "acceptee" },
  refuser: { de: "attente", vers: "refusee" },
  annuler: { de: "attente", vers: "annulee" },
  terminer: { de: "acceptee", vers: "terminee" },
};

export const schemaDemandeDevis = z.object({
  id: z.uuid(),
  /** Un service de la page, ou null pour autre chose. */
  service: court(80),
  besoin: z.string().trim().min(10, "Décrivez votre besoin en quelques mots").max(1000),
});
export type NouvelleDemandeDevis = z.input<typeof schemaDemandeDevis>;
export const schemaReponseDevis = z.object({ geste: z.enum(GESTES_DEVIS), message: z.string().trim().max(500).default("") });

interface Demande {
  id: string;
  service: string | null;
  besoin: string;
  statut: StatutDevis;
  reponse: string;
  creeLe: number;
  reponduLe: number | null;
}
/** Vue par le client. */
export interface DemandeEnvoyee extends Demande {
  entreprise: { id: string; nom: string };
}
/** Vue par l'entreprise. Le numéro du client n'arrive qu'une fois la demande acceptée. */
export interface DemandeRecue extends Demande {
  client: string;
  telephone: string | null;
}
