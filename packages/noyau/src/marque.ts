import { z } from "zod";

/** Ce qui fait qu'une entreprise se sent chez elle, dans tous ses modules. */
export interface Marque {
  slogan: string | null;
  /** Au format #rrggbb. Null : les couleurs de Fiessou. */
  couleur: string | null;
  accent: string | null;
  /** Version du logo. L'image se charge à part, une seule fois. */
  logo: string | null;
}
/** Ce qu'on peut montrer avant la connexion : rien qui dise qui a un compte. */
export interface Enseigne extends Omit<Marque, "logo"> {
  id: string;
  nom: string;
  /** L'image elle-même. */
  logo: string | null;
}
export const SANS_MARQUE: Marque = { slogan: null, couleur: null, accent: null, logo: null };

export const LOGO_MAX = 60_000;
export const schemaCouleur = z
  .string()
  .regex(/^#[0-9a-f]{6}$/)
  .nullable();
/** Pas de SVG : un tel fichier peut contenir un programme. */
export const schemaLogo = z
  .string()
  .max(LOGO_MAX)
  .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/)
  .nullable();

type Rvb = [number, number, number];
const lire = (c: string): Rvb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rvb;
const ecrire = (c: Rvb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** Mélange `part` de b dans a. */
const melanger = (a: string, b: string, part: number) => {
  const [x, y] = [lire(a), lire(b)];
  return ecrire(x.map((v, i) => v + (y[i]! - v) * part) as Rvb);
};
function luminance(c: string) {
  const [r, v, b] = lire(c).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)) as Rvb;
  return 0.2126 * r + 0.7152 * v + 0.0722 * b;
}
/** Rapport de contraste WCAG, de 1 à 21. */
export function contraste(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const NOIR = "#000000";
const BLANC = "#ffffff";
/** Le texte à poser sur une couleur. */
export const texteSur = (fond: string) => (contraste(fond, BLANC) >= 4.5 ? BLANC : contraste(fond, "#10272d") >= 4.5 ? "#10272d" : NOIR);
/** Fonce ou éclaircit une couleur jusqu'à ce qu'on la lise bien sur ces fonds. */
function lisible(couleur: string, ...fonds: string[]) {
  const vers = texteSur(fonds[0]!) === BLANC ? BLANC : NOIR;
  for (let part = 0; part < 1; part += 0.05) {
    const essai = melanger(couleur, vers, part);
    if (fonds.every((f) => contraste(essai, f) >= 4.5)) return essai;
  }
  return vers;
}

const FOND = { clair: "#ffffff", sombre: "#16202b" };
/** Les couleurs de l'interface, déduites d'une ou deux couleurs. Quel que soit le choix, chaque texte reste lisible. */
export function palette({ couleur, accent }: Pick<Marque, "couleur" | "accent">): Record<string, string> {
  if (!couleur) return {};
  const second = accent ?? couleur;
  const teinte = { clair: melanger(FOND.clair, couleur, 0.1), sombre: melanger(FOND.sombre, couleur, 0.22) };
  return {
    ciel: couleur,
    "sur-ciel": texteSur(couleur),
    // Le bas du menu : plus sombre, sauf si son texte est déjà sombre.
    nuit: texteSur(couleur) === BLANC ? melanger(couleur, "#050a12", 0.28) : couleur,
    // Les titres du menu : la seconde couleur, éclaircie ou foncée pour se lire dessus.
    or: lisible(second, couleur),
    plein: couleur,
    "sur-plein": texteSur(couleur),
    accent: second,
    "sur-accent": texteSur(second),
    teinte: `light-dark(${teinte.clair}, ${teinte.sombre})`,
    action: `light-dark(${lisible(couleur, FOND.clair, teinte.clair)}, ${lisible(couleur, FOND.sombre, teinte.sombre)})`,
  };
}
