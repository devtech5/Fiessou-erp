/**
 * Jours, heures, fériés et décompte des congés, repris de Maria Suite.
 *
 * Les jours se comptent en CENTIÈMES, entiers : 2,2 jours acquis par mois
 * s'écrivent 220. Comme l'argent, jamais de virgule flottante.
 */

const deux = (n: number) => String(n).padStart(2, "0");
/** La date locale, au format du journal : 2026-12-27. */
export function jourDe(instant: number) {
  const d = new Date(instant);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** L'heure de l'appareil, au format 08:05. */
export const heureDe = (instant: number) => {
  const d = new Date(instant);
  return `${deux(d.getHours())}:${deux(d.getMinutes())}`;
};

export function minutesDe(heure: string): number {
  const [h, m] = heure.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

export function heureValide(heure: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(heure);
}

/** Minutes de retard au-delà de la tolérance ; 0 si à l'heure. */
export function retardMinutes(arrivee: string, heureArrivee: string, tolerance: number): number {
  const ecart = minutesDe(arrivee) - minutesDe(heureArrivee);
  return ecart > tolerance ? ecart : 0;
}

function versDate(jour: string): Date {
  return new Date(`${jour}T00:00:00Z`);
}

export function versJour(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function ajouterJours(jour: string, n: number): string {
  const d = versDate(jour);
  d.setUTCDate(d.getUTCDate() + n);
  return versJour(d);
}

/** Jour de la semaine ISO : 1 = lundi … 7 = dimanche. */
export function jourSemaine(jour: string): number {
  const j = versDate(jour).getUTCDay();
  return j === 0 ? 7 : j;
}

export function joursEntre(debut: string, fin: string): string[] {
  const jours: string[] = [];
  for (let j = debut; j <= fin; j = ajouterJours(j, 1)) jours.push(j);
  return jours;
}

/** Jours de la première date à la seconde ; négatif si la seconde est avant. */
export const joursEntreDates = (de: string, a: string) => Math.round((Date.parse(a) - Date.parse(de)) / 86_400_000);

/** Dimanche de Pâques (calendrier grégorien, algorithme de Meeus/Butcher). */
export function paques(annee: number): string {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
}

export interface JourFerie {
  jour: string;
  libelle: string;
}

/**
 * Fériés connus d'avance, par pays : dates fixes et fêtes calées sur Pâques.
 *
 * Les fêtes musulmanes (Korité, Tabaski, Maouloud, Nuit du Destin) suivent
 * le calendrier lunaire et sont fixées chaque année par décret : elles se
 * saisissent à la main, jamais devinées.
 */
const FERIES_PAR_PAYS: Record<string, { fixes: [string, string][]; depuisPaques: [number, string][] }> = {
  CI: {
    fixes: [
      ["01-01", "Jour de l'an"],
      ["05-01", "Fête du travail"],
      ["08-07", "Fête de l'indépendance"],
      ["08-15", "Assomption"],
      ["11-01", "Toussaint"],
      ["11-15", "Journée nationale de la paix"],
      ["12-25", "Noël"],
    ],
    depuisPaques: [
      [1, "Lundi de Pâques"],
      [39, "Ascension"],
      [50, "Lundi de Pentecôte"],
    ],
  },
};

export function feriesProposes(pays: string, annee: number): JourFerie[] {
  const regle = FERIES_PAR_PAYS[pays.toUpperCase()];
  if (!regle) return [];
  const p = paques(annee);
  return [
    ...regle.fixes.map(([md, libelle]) => ({ jour: `${annee}-${md}`, libelle })),
    ...regle.depuisPaques.map(([n, libelle]) => ({ jour: ajouterJours(p, n), libelle })),
  ].sort((a, b) => a.jour.localeCompare(b.jour));
}

export interface OptionsDecompte {
  decompte: "ouvrables" | "ouvres";
  /** Jours travaillés de l'entreprise, ISO (1 = lundi). */
  joursTravailles: readonly number[];
  feries: ReadonlySet<string>;
}

/** Vrai si le jour se décompte d'un congé : ni dimanche (ou jour chômé), ni férié. */
export function jourDecompte(jour: string, o: OptionsDecompte): boolean {
  if (o.feries.has(jour)) return false;
  const js = jourSemaine(jour);
  return o.decompte === "ouvrables" ? js !== 7 : o.joursTravailles.includes(js);
}

/**
 * Jours décomptés d'un congé, en centièmes. Une demi-journée en tête
 * (départ l'après-midi) ou en queue (retour l'après-midi) retire 50.
 */
export function joursDecomptes(debut: string, fin: string, o: OptionsDecompte, demi: { debut?: boolean; fin?: boolean } = {}): number {
  if (fin < debut) return 0;
  const jours = joursEntre(debut, fin);
  let total = jours.filter((j) => jourDecompte(j, o)).length * 100;
  if (demi.debut && jourDecompte(debut, o)) total -= 50;
  if (demi.fin && fin !== debut && jourDecompte(fin, o)) total -= 50;
  if (demi.fin && fin === debut && !demi.debut && jourDecompte(fin, o)) total -= 50;
  return Math.max(0, total);
}

/** Mois de service ENTIERS entre deux jours : du 15 janvier au 6 octobre, 8. */
export function moisComplets(depuis: string, jusqua: string): number {
  if (jusqua < depuis) return 0;
  const [a1, m1, j1] = depuis.split("-").map(Number) as [number, number, number];
  const [a2, m2, j2] = jusqua.split("-").map(Number) as [number, number, number];
  let mois = (a2 - a1) * 12 + (m2 - m1);
  if (j2 < j1) mois -= 1;
  return Math.max(0, mois);
}

export interface ElementsSolde {
  /** Début du décompte : la dernière reprise de solde, sinon l'embauche. */
  depuis: string;
  aujourdhui: string;
  centiemesParMois: number;
  /** Solde repris à `depuis` (0 sans reprise). */
  reprise: number;
  /** Ajustements postérieurs (majorations, corrections), signés. */
  ajustements: number;
  /** Congés payés approuvés depuis `depuis`. */
  pris: number;
  /** Congés payés demandés, pas encore décidés. */
  enAttente: number;
}

export interface Solde {
  acquis: number;
  pris: number;
  enAttente: number;
  /** Disponible aujourd'hui, avant les demandes en attente. */
  solde: number;
  /** Ce qui restera si les demandes en attente sont accordées. */
  apresDemandes: number;
}

export function calculerSolde(e: ElementsSolde): Solde {
  const acquis = moisComplets(e.depuis, e.aujourdhui) * e.centiemesParMois;
  const solde = e.reprise + acquis + e.ajustements - e.pris;
  return { acquis, pris: e.pris, enAttente: e.enAttente, solde, apresDemandes: solde - e.enAttente };
}

/** « 26,4 j », « 1 j », « 0,5 j ». */
export function formatJours(centiemes: number): string {
  const v = centiemes / 100;
  return `${v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} j`;
}

export function minutesEntre(debut: string, fin: string): number {
  const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  return m(fin) - m(debut);
}

/** « 2 h 30 », « 45 min », « 3 h ». */
export function formatDuree(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/**
 * Minutes converties en centièmes de jour, sur la durée de la journée de
 * l'entreprise ; arrondi au centième le plus proche, en entiers.
 */
export function centiemesDeMinutes(minutes: number, minutesJournee: number): number {
  if (minutesJournee <= 0 || minutes <= 0) return 0;
  return Math.floor((minutes * 200 + minutesJournee) / (2 * minutesJournee));
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 2026-12 » devient « décembre 2026 ». */
export const libelleMois = (mois: string) => `${MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;
export const moisDe = (jour: string) => jour.slice(0, 7);
export const finDeMois = (mois: string) => versJour(new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)));
/** Le mois d'avant ou d'après : `moisVoisin("2026-01", -1)` donne « 2025-12 ». */
export const moisVoisin = (mois: string, ecart: number) =>
  versJour(new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + ecart, 1))).slice(0, 7);
/** « jeu. 3 déc. » */
export const jourCourt = (jour: string) =>
  versDate(jour).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
export const jourLong = (jour: string) =>
  versDate(jour).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
