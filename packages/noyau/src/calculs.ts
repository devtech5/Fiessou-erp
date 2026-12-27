/**
 * Calculs chantier, repris de Maria Suite : béton, maçonnerie, carrelage,
 * pente, escalier, angle droit. Tout se calcule sur l'appareil, sans réseau.
 *
 * Tout est entier : longueurs en millimètres, volumes en litres, masses en
 * kilogrammes. Une quantité à acheter s'arrondit toujours au-dessus : un sac de
 * ciment qui manque arrête le coulage.
 */

// ------------------------------------------------------------- arithmétique

/** Division entière arrondie au-dessus, pour des quantités positives. */
export function diviserAuDessus(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error("Diviseur nul ou négatif.");
  if (a <= 0n) return 0n;
  return (a + b - 1n) / b;
}

/** Division entière arrondie au plus proche (la moitié monte), pour des quantités positives. */
export function diviserArrondi(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error("Diviseur nul ou négatif.");
  return (2n * a + b) / (2n * b);
}

/** Racine carrée entière arrondie au plus proche, exacte quelle que soit la taille. */
export function racineArrondie(n: bigint): bigint {
  if (n < 0n) throw new Error("Racine d'un nombre négatif.");
  if (n < 2n) return n;
  // L'estimation flottante tombe à une unité près pour les tailles d'ici
  // (moins de 10¹⁵) ; les deux boucles la rendent exacte.
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x -= 1n;
  while ((x + 1n) * (x + 1n) <= n) x += 1n;
  // ⌊√n⌋ = x ; on monte si n dépasse (x + ½)² = x² + x + ¼.
  return n - x * x > x ? x + 1n : x;
}

const n = (b: bigint): number => Number(b);

// ------------------------------------------------------------------ saisie

/**
 * Lit un nombre décimal saisi à la française (« 3,25 », « 3.25 », « 12 »)
 * et le rend en entier multiplié par 10^decimales, SANS passer par un
 * flottant. `null` si la saisie n'est pas un nombre positif, ou porte plus
 * de décimales que l'unité n'en admet.
 *
 *   lireDecimal("3,25", 3) -> 3250     (mètres en millimètres)
 *   lireDecimal("2,5", 2)  -> 250      (pour cent en centièmes)
 */
export function lireDecimal(texte: string, decimales: number): number | null {
  const t = texte.trim().replace(/\s/g, "").replace(",", ".");
  const m = /^(\d{1,9})(?:\.(\d*))?$/.exec(t);
  if (!m) return null;
  const fraction = m[2] ?? "";
  if (fraction.length > decimales) return null;
  return Number(m[1]) * 10 ** decimales + Number((fraction + "0".repeat(decimales)).slice(0, decimales) || "0");
}

/** Mètres saisis, en millimètres. */
export const metresEnMm = (texte: string) => lireDecimal(texte, 3);
/** Centimètres saisis, en millimètres. */
export const centimetresEnMm = (texte: string) => lireDecimal(texte, 1);

/** Plus grande longueur admise : 10 km. Au-delà, c'est une faute de frappe. */
export const LONGUEUR_MAX_MM = 10_000_000;

function longueur(mm: number, quoi: string): bigint {
  if (!Number.isSafeInteger(mm) || mm <= 0) throw new Error(`${quoi} : saisissez une longueur positive.`);
  if (mm > LONGUEUR_MAX_MM) throw new Error(`${quoi} : plus de 10 km, vérifiez la saisie.`);
  return BigInt(mm);
}

function entierPositif(v: number, quoi: string, max = 100_000): bigint {
  if (!Number.isSafeInteger(v) || v <= 0) throw new Error(`${quoi} : saisissez un nombre entier positif.`);
  if (v > max) throw new Error(`${quoi} : plus de ${max}, vérifiez la saisie.`);
  return BigInt(v);
}

// ---------------------------------------------------------------- réglages

export const OUVRAGES_BETON = {
  proprete: "Béton de propreté",
  fondation: "Semelles et fondations",
  longrine: "Longrines et chaînages",
  poteau_poutre: "Poteaux et poutres",
  dalle: "Dalle pleine",
  dallage: "Dallage sur terre-plein",
} as const;
export type OuvrageBeton = keyof typeof OUVRAGES_BETON;
export const CLES_OUVRAGES = Object.keys(OUVRAGES_BETON) as OuvrageBeton[];

/** Composition d'un mètre cube de béton en place. */
export interface DosageBeton {
  cimentKg: number;
  sableL: number;
  gravierL: number;
  eauL: number;
  /** Ratio d'armatures : kilogrammes d'acier par m³ de béton. */
  ferKg: number;
}

export const AGGLOS = {
  creux_10: "Agglo creux de 10 (40 × 20 × 10)",
  creux_15: "Agglo creux de 15 (40 × 20 × 15)",
  creux_20: "Agglo creux de 20 (40 × 20 × 20)",
  plein_15: "Agglo plein de 15 (40 × 20 × 15)",
} as const;
export type Agglo = keyof typeof AGGLOS;
export const CLES_AGGLOS = Object.keys(AGGLOS) as Agglo[];

export interface RatioAgglo {
  /** Blocs par m² de mur, en CENTIÈMES : 1250 = 12,5 blocs. */
  centiemesParM2: number;
  /** Mortier de pose, en litres par m² de mur. */
  mortierLParM2: number;
}

/** Composition d'un mètre cube de mortier (pose, chape, carrelage). */
export interface DosageMortier {
  cimentKg: number;
  sableL: number;
  eauL: number;
}

export interface ReglagesCalculs {
  /** Poids d'un sac de ciment. 50 kg en Côte d'Ivoire. */
  sacCimentKg: number;
  /** Longueur commerciale d'une barre de fer. */
  barreFerMm: number;
  beton: Record<OuvrageBeton, DosageBeton>;
  /** Pertes au coulage : débordements, fond de toupie, surépaisseurs. */
  pertesBetonPct: number;
  agglos: Record<Agglo, RatioAgglo>;
  /** Casse et coupes des agglos. */
  pertesAgglosPct: number;
  mortier: DosageMortier;
  /** Coupes et casse du carrelage. */
  pertesCarrelagePct: number;
  colleKgParM2: number;
  sacColleKg: number;
  /** Épaisseur du lit de mortier d'un carrelage posé au mortier. */
  mortierCarrelageMm: number;
}

/**
 * Ratios de départ, pratique courante des chantiers ivoiriens. À attester
 * par un conducteur de travaux avant tout usage engageant : un ratio
 * d'armatures se tire du plan de ferraillage, pas d'une moyenne.
 */
export const REGLAGES_DEFAUT: ReglagesCalculs = {
  sacCimentKg: 50,
  barreFerMm: 12_000,
  beton: {
    proprete: { cimentKg: 150, sableL: 400, gravierL: 800, eauL: 100, ferKg: 0 },
    fondation: { cimentKg: 350, sableL: 400, gravierL: 800, eauL: 175, ferKg: 50 },
    longrine: { cimentKg: 350, sableL: 400, gravierL: 800, eauL: 175, ferKg: 90 },
    poteau_poutre: { cimentKg: 350, sableL: 400, gravierL: 800, eauL: 175, ferKg: 120 },
    dalle: { cimentKg: 350, sableL: 400, gravierL: 800, eauL: 175, ferKg: 90 },
    dallage: { cimentKg: 300, sableL: 400, gravierL: 800, eauL: 170, ferKg: 0 },
  },
  pertesBetonPct: 5,
  agglos: {
    creux_10: { centiemesParM2: 1250, mortierLParM2: 12 },
    creux_15: { centiemesParM2: 1250, mortierLParM2: 18 },
    creux_20: { centiemesParM2: 1250, mortierLParM2: 22 },
    plein_15: { centiemesParM2: 1250, mortierLParM2: 20 },
  },
  pertesAgglosPct: 5,
  mortier: { cimentKg: 300, sableL: 1000, eauL: 200 },
  pertesCarrelagePct: 10,
  colleKgParM2: 5,
  sacColleKg: 25,
  mortierCarrelageMm: 30,
};

// --------------------------------------------------------------------- fer

/**
 * Poids linéique des aciers haute adhérence, en grammes par mètre :
 * 7 850 kg/m³ × π d² / 4. Grandeur physique, pas un réglage.
 */
export const FER_GRAMMES_PAR_METRE = {
  6: 222,
  8: 395,
  10: 617,
  12: 888,
  14: 1208,
  16: 1578,
  20: 2466,
  25: 3853,
} as const;
export type DiametreFer = keyof typeof FER_GRAMMES_PAR_METRE;
export const DIAMETRES_FER = Object.keys(FER_GRAMMES_PAR_METRE).map(Number) as DiametreFer[];

// ------------------------------------------------------------------- béton

export interface SaisieBeton {
  ouvrage: OuvrageBeton;
  longueurMm: number;
  largeurMm: number;
  /** Épaisseur d'une dalle, hauteur d'un poteau ou d'une semelle. */
  hauteurMm: number;
  /** Éléments identiques : 12 poteaux, 8 semelles. */
  nombre: number;
  /** Diamètre principal, pour compter les barres ; sinon le fer reste en kg. */
  diametreFer?: DiametreFer | null;
}

export interface ResultatBeton {
  /** Volume théorique, en litres (1 m³ = 1 000 L). */
  volumeL: number;
  /** Volume à commander ou à gâcher, pertes comprises. */
  volumeCommandeL: number;
  cimentKg: number;
  sacsCiment: number;
  sableL: number;
  gravierL: number;
  eauL: number;
  ferKg: number;
  barresFer: number | null;
}

export function calculerBeton(s: SaisieBeton, r: ReglagesCalculs): ResultatBeton {
  const volMm3 =
    longueur(s.longueurMm, "Longueur") *
    longueur(s.largeurMm, "Largeur") *
    longueur(s.hauteurMm, "Épaisseur ou hauteur") *
    entierPositif(s.nombre, "Nombre d'éléments");
  const d = r.beton[s.ouvrage];
  if (!d) throw new Error("Ouvrage inconnu.");
  const pertes = BigInt(100 + r.pertesBetonPct);
  // Volume en m³ = mm³ / 10⁹ ; pertes comprises : × (100 + p) / 100.
  const avecPertes = volMm3 * pertes; // en mm³ × 100
  const M3_POURCENT = 100_000_000_000n; // 10⁹ mm³ × 100
  const ferG = diviserAuDessus(volMm3 * BigInt(d.ferKg), 1_000_000n); // fer sur le volume théorique : le ratio inclut déjà recouvrements et chutes
  const poids = s.diametreFer ? FER_GRAMMES_PAR_METRE[s.diametreFer] : null;
  return {
    volumeL: n(diviserAuDessus(volMm3, 1_000_000n)),
    volumeCommandeL: n(diviserAuDessus(avecPertes, 100_000_000n)),
    cimentKg: n(diviserAuDessus(avecPertes * BigInt(d.cimentKg), M3_POURCENT)),
    sacsCiment: n(diviserAuDessus(avecPertes * BigInt(d.cimentKg), M3_POURCENT * BigInt(r.sacCimentKg))),
    sableL: n(diviserAuDessus(avecPertes * BigInt(d.sableL), M3_POURCENT)),
    gravierL: n(diviserAuDessus(avecPertes * BigInt(d.gravierL), M3_POURCENT)),
    eauL: n(diviserAuDessus(avecPertes * BigInt(d.eauL), M3_POURCENT)),
    ferKg: n(diviserAuDessus(ferG, 1000n)),
    // Longueur de fer en mm = g / (g/m) × 1000 ; barres = longueur / barre.
    barresFer:
      poids === null ? null : n(diviserAuDessus(volMm3 * BigInt(d.ferKg) * 1000n, 1_000_000n * BigInt(poids) * BigInt(r.barreFerMm))),
  };
}

// -------------------------------------------------------------- maçonnerie

export interface Ouverture {
  largeurMm: number;
  hauteurMm: number;
  nombre: number;
}

export interface SaisieMaconnerie {
  agglo: Agglo;
  longueurMm: number;
  hauteurMm: number;
  ouvertures: Ouverture[];
}

export interface ResultatMaconnerie {
  surfaceBruteMm2: number;
  surfaceOuverturesMm2: number;
  surfaceNetteMm2: number;
  /** Blocs à poser, sans les pertes. */
  blocsTheoriques: number;
  /** Blocs à commander, pertes comprises. */
  blocs: number;
  mortierL: number;
  cimentKg: number;
  sacsCiment: number;
  sableL: number;
  eauL: number;
}

export function calculerMaconnerie(s: SaisieMaconnerie, r: ReglagesCalculs): ResultatMaconnerie {
  const brute = longueur(s.longueurMm, "Longueur du mur") * longueur(s.hauteurMm, "Hauteur du mur");
  let ouvertures = 0n;
  for (const [i, o] of s.ouvertures.entries()) {
    const quoi = `Ouverture ${i + 1}`;
    ouvertures +=
      longueur(o.largeurMm, `${quoi}, largeur`) * longueur(o.hauteurMm, `${quoi}, hauteur`) * entierPositif(o.nombre, `${quoi}, nombre`);
  }
  const nette = brute - ouvertures;
  if (nette <= 0n) throw new Error("Les ouvertures couvrent tout le mur : vérifiez les dimensions.");
  const a = r.agglos[s.agglo];
  if (!a) throw new Error("Type d'agglo inconnu.");
  const M2 = 1_000_000n; // mm² par m²
  // Mortier en litres ; mortier en m³ = L / 1000.
  const mortierMm2L = nette * BigInt(a.mortierLParM2); // ÷ 10⁶ = litres
  const dm = r.mortier;
  return {
    surfaceBruteMm2: n(brute),
    surfaceOuverturesMm2: n(ouvertures),
    surfaceNetteMm2: n(nette),
    blocsTheoriques: n(diviserAuDessus(nette * BigInt(a.centiemesParM2), M2 * 100n)),
    blocs: n(diviserAuDessus(nette * BigInt(a.centiemesParM2) * BigInt(100 + r.pertesAgglosPct), M2 * 100n * 100n)),
    mortierL: n(diviserAuDessus(mortierMm2L, M2)),
    cimentKg: n(diviserAuDessus(mortierMm2L * BigInt(dm.cimentKg), M2 * 1000n)),
    sacsCiment: n(diviserAuDessus(mortierMm2L * BigInt(dm.cimentKg), M2 * 1000n * BigInt(r.sacCimentKg))),
    sableL: n(diviserAuDessus(mortierMm2L * BigInt(dm.sableL), M2 * 1000n)),
    eauL: n(diviserAuDessus(mortierMm2L * BigInt(dm.eauL), M2 * 1000n)),
  };
}

// --------------------------------------------------------------- carrelage

/**
 * Formats courants sur le marché ivoirien, et pièces par carton. Le carton
 * varie d'une marque à l'autre : il se corrige à chaque calcul.
 */
export const FORMATS_CARRELAGE = [
  { cle: "30x30", longueurMm: 300, largeurMm: 300, parCarton: 11 },
  { cle: "40x40", longueurMm: 400, largeurMm: 400, parCarton: 10 },
  { cle: "45x45", longueurMm: 450, largeurMm: 450, parCarton: 8 },
  { cle: "50x50", longueurMm: 500, largeurMm: 500, parCarton: 6 },
  { cle: "60x60", longueurMm: 600, largeurMm: 600, parCarton: 4 },
  { cle: "30x60", longueurMm: 600, largeurMm: 300, parCarton: 8 },
  { cle: "25x40", longueurMm: 400, largeurMm: 250, parCarton: 15 },
] as const;

export type PoseCarrelage = "colle" | "mortier";

export interface SaisieCarrelage {
  longueurMm: number;
  largeurMm: number;
  carreauLongueurMm: number;
  carreauLargeurMm: number;
  parCarton: number;
  pose: PoseCarrelage;
  /** Largeur totale des portes, retirée du linéaire de plinthes. Zéro sans plinthes à compter. */
  portesMm: number;
  plinthes: boolean;
}

export interface ResultatCarrelage {
  surfaceMm2: number;
  carreaux: number;
  cartons: number;
  /** Surface réellement achetée, cartons entiers. */
  surfaceAcheteeMm2: number;
  colleKg: number | null;
  sacsColle: number | null;
  mortierL: number | null;
  cimentKg: number | null;
  sacsCiment: number | null;
  sableL: number | null;
  plinthesMm: number | null;
  /** Plinthes découpées dans des carreaux de la longueur du format. */
  plinthesPieces: number | null;
}

export function calculerCarrelage(s: SaisieCarrelage, r: ReglagesCalculs): ResultatCarrelage {
  const L = longueur(s.longueurMm, "Longueur de la pièce");
  const l = longueur(s.largeurMm, "Largeur de la pièce");
  const cL = longueur(s.carreauLongueurMm, "Longueur du carreau");
  const cl = longueur(s.carreauLargeurMm, "Largeur du carreau");
  const parCarton = entierPositif(s.parCarton, "Carreaux par carton", 500);
  const surface = L * l;
  const carreaux = diviserAuDessus(surface * BigInt(100 + r.pertesCarrelagePct), cL * cl * 100n);
  const cartons = diviserAuDessus(carreaux, parCarton);
  const M2 = 1_000_000n;
  const colle = s.pose === "colle";
  const mortierMm3 = surface * BigInt(r.mortierCarrelageMm); // ÷ 10⁶ = litres
  const dm = r.mortier;
  let plinthesMm: bigint | null = null;
  if (s.plinthes) {
    const portes = BigInt(Math.max(0, Math.trunc(s.portesMm) || 0));
    const perimetre = 2n * (L + l);
    plinthesMm = perimetre > portes ? perimetre - portes : 0n;
  }
  return {
    surfaceMm2: n(surface),
    carreaux: n(carreaux),
    cartons: n(cartons),
    surfaceAcheteeMm2: n(cartons * parCarton * cL * cl),
    colleKg: colle ? n(diviserAuDessus(surface * BigInt(r.colleKgParM2), M2)) : null,
    sacsColle: colle ? n(diviserAuDessus(surface * BigInt(r.colleKgParM2), M2 * BigInt(r.sacColleKg))) : null,
    mortierL: colle ? null : n(diviserAuDessus(mortierMm3, M2)),
    cimentKg: colle ? null : n(diviserAuDessus(mortierMm3 * BigInt(dm.cimentKg), M2 * 1000n)),
    sacsCiment: colle ? null : n(diviserAuDessus(mortierMm3 * BigInt(dm.cimentKg), M2 * 1000n * BigInt(r.sacCimentKg))),
    sableL: colle ? null : n(diviserAuDessus(mortierMm3 * BigInt(dm.sableL), M2 * 1000n)),
    plinthesMm: plinthesMm === null ? null : n(plinthesMm),
    plinthesPieces: plinthesMm === null ? null : n(diviserAuDessus(plinthesMm * BigInt(100 + r.pertesCarrelagePct), cL * 100n)),
  };
}

// ------------------------------------------------------------------- pente

export interface SaisiePente {
  /** Deux des trois suffisent ; le troisième se déduit. */
  longueurMm: number | null;
  hauteurMm: number | null;
  /** Pente en centièmes de pour cent : 150 = 1,5 %. */
  penteCentiemes: number | null;
}

export interface ResultatPente {
  longueurMm: number;
  hauteurMm: number;
  penteCentiemes: number;
  /** Angle en centièmes de degré : 286 = 2,86°. */
  angleCentiemes: number;
  /** Longueur réelle, le long de la pente. */
  rampantMm: number;
}

/** Centièmes de degré d'un angle donné par sa tangente h / l. Trigonométrie : le seul flottant du module, arrondi aussitôt. */
function angleCentiemes(h: bigint, l: bigint): number {
  return Math.round((Math.atan2(Number(h), Number(l)) * 180 * 100) / Math.PI);
}

export function calculerPente(s: SaisiePente): ResultatPente {
  const connus = [s.longueurMm, s.hauteurMm, s.penteCentiemes].filter((v) => v !== null && v !== undefined).length;
  if (connus < 2) throw new Error("Renseignez deux valeurs sur trois.");
  let L: bigint;
  let H: bigint;
  if (s.longueurMm !== null && s.hauteurMm !== null) {
    L = longueur(s.longueurMm, "Longueur horizontale");
    if (!Number.isSafeInteger(s.hauteurMm) || s.hauteurMm < 0) throw new Error("Hauteur : saisissez une hauteur positive ou nulle.");
    H = BigInt(s.hauteurMm);
  } else if (s.longueurMm !== null) {
    L = longueur(s.longueurMm, "Longueur horizontale");
    H = diviserArrondi(L * BigInt(pente(s.penteCentiemes)), 10_000n);
  } else {
    H = longueur(s.hauteurMm as number, "Hauteur");
    const p = pente(s.penteCentiemes);
    if (p === 0) throw new Error("Une pente nulle ne donne aucune longueur.");
    L = diviserArrondi(H * 10_000n, BigInt(p));
  }
  if (L <= 0n) throw new Error("Longueur horizontale nulle.");
  return {
    longueurMm: n(L),
    hauteurMm: n(H),
    penteCentiemes: s.longueurMm !== null && s.hauteurMm !== null ? n(diviserArrondi(H * 10_000n, L)) : pente(s.penteCentiemes),
    angleCentiemes: angleCentiemes(H, L),
    rampantMm: n(racineArrondie(L * L + H * H)),
  };
}

function pente(p: number | null): number {
  if (p === null || !Number.isSafeInteger(p) || p < 0) throw new Error("Pente : saisissez un pourcentage positif.");
  if (p > 100_000) throw new Error("Pente : plus de 1 000 %, vérifiez la saisie.");
  return p;
}

// ---------------------------------------------------------------- escalier

/** 2 H + G ≈ 630 mm : le pas moyen d'un adulte (formule de Blondel). */
export const BLONDEL_MM = 630;

export type ConfortEscalier = "confortable" | "acceptable" | "non_conforme";
export const LIBELLES_CONFORT: Record<ConfortEscalier, string> = {
  confortable: "Confortable",
  acceptable: "Acceptable, mais raide ou court",
  non_conforme: "Non conforme : inconfortable ou dangereux",
};

export interface SaisieEscalier {
  hauteurMm: number;
  /** Hauteur de marche visée ; 170 mm à défaut. */
  marcheVoulueMm: number | null;
  /** Longueur au sol disponible (reculement) ; sinon le giron suit Blondel. */
  reculementMm: number | null;
}

export interface ResultatEscalier {
  /** Nombre de marches, c'est-à-dire de hauteurs à franchir. */
  marches: number;
  /** Hauteur de marche, au millimètre inférieur. */
  hauteurMarcheMm: number;
  /** Marches d'un millimètre de plus, pour tomber juste sur la hauteur totale. */
  marchesPlusHautes: number;
  /** Profondeur de marche. Il y a un giron de moins que de marches : la dernière arrive au palier. */
  gironMm: number;
  reculementMm: number;
  blondelMm: number;
  angleCentiemes: number;
  confort: ConfortEscalier;
}

export function calculerEscalier(s: SaisieEscalier): ResultatEscalier {
  const H = longueur(s.hauteurMm, "Hauteur à franchir");
  if (H > 20_000n) throw new Error("Hauteur à franchir : plus de 20 m, vérifiez la saisie.");
  const voulue = s.marcheVoulueMm === null ? 170n : longueur(s.marcheVoulueMm, "Hauteur de marche");
  if (voulue < 100n || voulue > 250n) throw new Error("Hauteur de marche : entre 10 et 25 cm.");
  const marches = diviserArrondi(H, voulue) || 1n;
  const h = H / marches;
  const reste = H - h * marches;
  const girons = marches - 1n;
  let g: bigint;
  if (s.reculementMm !== null) {
    const recul = longueur(s.reculementMm, "Reculement");
    g = girons > 0n ? recul / girons : recul;
  } else {
    // Blondel sur la hauteur moyenne, arrondie : 2 H + G = 630.
    const hMoyen = diviserArrondi(H, marches);
    g = BigInt(BLONDEL_MM) - 2n * hMoyen;
    if (g < 0n) g = 0n;
  }
  const recul = g * girons;
  const blondel = 2n * diviserArrondi(H, marches) + g;
  const hm = n(diviserArrondi(H, marches));
  const gm = n(g);
  const bm = n(blondel);
  let confort: ConfortEscalier;
  if (hm >= 150 && hm <= 180 && gm >= 240 && gm <= 300 && bm >= 600 && bm <= 650) confort = "confortable";
  else if (hm > 200 || gm < 220 || bm < 580 || bm > 680) confort = "non_conforme";
  else confort = "acceptable";
  return {
    marches: n(marches),
    hauteurMarcheMm: n(h),
    marchesPlusHautes: n(reste),
    gironMm: gm,
    reculementMm: n(recul),
    blondelMm: bm,
    angleCentiemes: recul > 0n ? angleCentiemes(H, recul) : 9000,
    confort,
  };
}

// ------------------------------------------------------------- angle droit

/** Écart toléré sur la diagonale d'un tracé d'implantation. */
export const TOLERANCE_EQUERRE_MM = 5;

export interface ResultatEquerre {
  diagonaleMm: number;
  /** Diagonale mesurée moins diagonale théorique ; `null` sans mesure. */
  ecartMm: number | null;
  verdict: "droit" | "ouvert" | "ferme" | null;
}

/**
 * Pythagore : la diagonale d'un angle droit de côtés A et B vaut √(A² + B²).
 * Mesurée plus longue, l'angle est ouvert (plus de 90°) ; plus courte, fermé.
 */
export function calculerEquerre(aMm: number, bMm: number, diagonaleMesureeMm: number | null): ResultatEquerre {
  const a = longueur(aMm, "Côté A");
  const b = longueur(bMm, "Côté B");
  const d = n(racineArrondie(a * a + b * b));
  if (diagonaleMesureeMm === null) return { diagonaleMm: d, ecartMm: null, verdict: null };
  const m = n(longueur(diagonaleMesureeMm, "Diagonale mesurée"));
  const ecart = m - d;
  return {
    diagonaleMm: d,
    ecartMm: ecart,
    verdict: Math.abs(ecart) <= TOLERANCE_EQUERRE_MM ? "droit" : ecart > 0 ? "ouvert" : "ferme",
  };
}

// --------------------------------------------------------------- affichage

const fr = new Intl.NumberFormat("fr-FR");

/** Un entier mis à l'échelle (3250 avec 3 décimales) en texte français (« 3,25 »), sans flottant. */
export function formatEchelle(valeur: number, decimales: number, maxDecimales = decimales): string {
  const signe = valeur < 0 ? "-" : "";
  const abs = Math.abs(valeur);
  const base = 10 ** decimales;
  const entier = Math.floor(abs / base);
  let fraction = String(abs % base)
    .padStart(decimales, "0")
    .slice(0, maxDecimales);
  fraction = fraction.replace(/0+$/, "");
  return `${signe}${fr.format(entier)}${fraction ? `,${fraction}` : ""}`;
}

/** Millimètres en mètres lisibles : 3250 -> « 3,25 m ». */
export const mmEnM = (mm: number) => `${formatEchelle(mm, 3)} m`;
/** Litres en mètres cubes : 4725 -> « 4,725 m³ ». */
export const litresEnM3 = (l: number) => `${formatEchelle(l, 3)} m³`;
/** mm² en m², deux décimales tronquées : 12_345_678 -> « 12,34 m² ». */
export const mm2EnM2 = (mm2: number) => `${formatEchelle(Math.floor(mm2 / 10_000), 2)} m²`;
/** Centièmes en texte : 150 -> « 1,5 ». */
export const enCentiemes = (c: number) => formatEchelle(c, 2);
