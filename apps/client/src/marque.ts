import { useEffect, useSyncExternalStore } from "react";

import { LOGO_MAX, palette, SANS_MARQUE, type Enseigne, type Entreprise } from "@fiessou/noyau";

import { api } from "./api.ts";

/**
 * L'enseigne de la dernière entreprise ouverte ici. Elle reste après la
 * déconnexion : l'écran de connexion est déjà celui de la maison.
 */
const CLE = "fiessou-enseigne";
interface Memoire extends Enseigne {
  /** Un employé entre avec son numéro, un patron avec son e-mail. */
  employe: boolean;
}
const lireMemoire = (): Memoire | null => JSON.parse(localStorage.getItem(CLE) ?? "null") as Memoire | null;
let memoire = lireMemoire();
const abonnes = new Set<() => void>();
const abonner = (prevenir: () => void) => (abonnes.add(prevenir), () => void abonnes.delete(prevenir));
function retenir(m: Memoire | null) {
  if (JSON.stringify(m) === JSON.stringify(memoire)) return;
  memoire = m;
  if (m) localStorage.setItem(CLE, JSON.stringify(m));
  else localStorage.removeItem(CLE);
  for (const prevenir of abonnes) prevenir();
}
export const useEnseigneRetenue = () => useSyncExternalStore(abonner, () => memoire);
export const oublierEnseigne = () => retenir(null);

/** Les logos déjà reçus, par entreprise. Une nouvelle version remplace l'ancienne. */
const cleLogo = (id: string) => `fiessou-logo-${id}`;
export function lireLogo({ id, marque }: Entreprise): string | null {
  const garde = JSON.parse(localStorage.getItem(cleLogo(id)) ?? "null") as { version: string; image: string } | null;
  // L'ancien logo vaut mieux que rien en attendant le nouveau.
  return marque?.logo && garde ? garde.image : null;
}

const enCours = new Set<string>();
async function chargerLogo({ id, marque }: Entreprise) {
  const garde = JSON.parse(localStorage.getItem(cleLogo(id)) ?? "null") as { version: string } | null;
  if (!marque?.logo || garde?.version === marque.logo || enCours.has(marque.logo)) return;
  enCours.add(marque.logo);
  try {
    const { logo } = await api.enseigne(id);
    if (logo) localStorage.setItem(cleLogo(id), JSON.stringify({ version: marque.logo, image: logo }));
    for (const prevenir of abonnes) prevenir();
  } catch {
    // Sans Internet, on réessaiera à la prochaine ouverture.
  } finally {
    enCours.delete(marque.logo);
  }
}

export function habiller(e: Pick<Enseigne, "nom" | "couleur" | "accent"> | null) {
  const racine = document.documentElement;
  const vars = palette(e ?? SANS_MARQUE);
  for (const nom of ["ciel", "sur-ciel", "nuit", "or", "plein", "sur-plein", "accent", "sur-accent", "teinte", "action"]) {
    if (vars[nom]) racine.style.setProperty(`--${nom}`, vars[nom]);
    else racine.style.removeProperty(`--${nom}`);
  }
  document.title = e?.nom ?? "Fiessou";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", e?.couleur ?? "#0e5e6b");
}

/** L'enseigne à montrer, et l'application habillée à ses couleurs. */
export function useEnseigne(entreprise: Entreprise | null, neutre: boolean): Enseigne | null {
  const retenue = useEnseigneRetenue();
  const logo = useSyncExternalStore(abonner, () => (entreprise ? lireLogo(entreprise) : null));
  const enseigne: Enseigne | null = neutre
    ? null
    : entreprise
      ? { ...SANS_MARQUE, ...entreprise.marque, id: entreprise.id, nom: entreprise.nom, logo }
      : retenue;
  const cle = JSON.stringify(enseigne);
  const role = entreprise?.role;
  useEffect(() => {
    const e = JSON.parse(cle) as Enseigne | null;
    habiller(e);
    if (e && role) retenir({ ...e, employe: role !== "proprietaire" });
  }, [cle, role]);
  useEffect(() => {
    if (entreprise) void chargerLogo(entreprise);
  }, [entreprise?.id, entreprise?.marque?.logo]);
  return enseigne;
}

export const lienInvitation = (id: string) => `${location.origin}/#chez-${id}`;
/** Le lien envoyé à une seule personne : il accepte d'avance son téléphone. */
export const lienPersonnel = (id: string, jeton: string) => `${location.origin}/#invite-${id}-${jeton}`;
const INVITATION = "fiessou-invitation";
export const lireInvitation = () => localStorage.getItem(INVITATION);
export const oublierInvitation = () => localStorage.removeItem(INVITATION);

/** Le lien reçu du patron habille l'écran avant même la connexion. */
export async function accueillirInvite() {
  const lu = /^#(?:chez|invite)-([0-9a-f-]{36})(?:-([\w-]{20,100}))?$/.exec(location.hash);
  if (!lu) return;
  const id = lu[1]!;
  if (lu[2]) localStorage.setItem(INVITATION, lu[2]);
  history.replaceState(null, "", location.pathname);
  retenir({ ...(await api.enseigne(id)), employe: true });
}
habiller(memoire);

/** Prépare un logo léger, sans le déformer, et propose les couleurs qu'il contient. */
export async function preparerLogo(fichier: Blob): Promise<{ image: string; couleurs: string[] }> {
  const image = new Image();
  image.src = URL.createObjectURL(fichier);
  try {
    await image.decode();
  } catch {
    throw new Error("Cette image ne peut pas être lue. Essayez un fichier PNG ou JPEG.");
  } finally {
    URL.revokeObjectURL(image.src);
  }
  const dessiner = (cote: number, fond?: string) => {
    const echelle = Math.min(1, cote / Math.max(image.naturalWidth, image.naturalHeight));
    const toile = document.createElement("canvas");
    toile.width = Math.max(1, Math.round(image.naturalWidth * echelle));
    toile.height = Math.max(1, Math.round(image.naturalHeight * echelle));
    const d = toile.getContext("2d")!;
    if (fond) {
      d.fillStyle = fond;
      d.fillRect(0, 0, toile.width, toile.height);
    }
    d.drawImage(image, 0, 0, toile.width, toile.height);
    return toile;
  };
  const petite = dessiner(64);
  const couleurs = couleursDe(petite.getContext("2d")!.getImageData(0, 0, petite.width, petite.height).data);
  for (const essai of [
    () => dessiner(320).toDataURL("image/png"),
    () => dessiner(200).toDataURL("image/png"),
    () => dessiner(320, "#fff").toDataURL("image/jpeg", 0.8),
    () => dessiner(200, "#fff").toDataURL("image/jpeg", 0.7),
  ]) {
    const resultat = essai();
    if (resultat.length <= LOGO_MAX) return { image: resultat, couleurs };
  }
  throw new Error("Ce logo est trop lourd. Essayez-en un autre.");
}

/** Les teintes vives les plus présentes, assez éloignées l'une de l'autre. */
function couleursDe(pixels: Uint8ClampedArray): string[] {
  const parTeinte = Array.from({ length: 24 }, () => ({ poids: 0, r: 0, v: 0, b: 0 }));
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, v, b, a] = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!, pixels[i + 3]!];
    const [max, min] = [Math.max(r, v, b), Math.min(r, v, b)];
    const ecart = max - min;
    if (a < 200 || ecart < 45) continue;
    const t = max === r ? ((v - b) / ecart + 6) % 6 : max === v ? (b - r) / ecart + 2 : (r - v) / ecart + 4;
    const groupe = parTeinte[Math.floor(t * 4) % 24]!;
    const poids = ecart / 255;
    groupe.poids += poids;
    groupe.r += r * poids;
    groupe.v += v * poids;
    groupe.b += b * poids;
  }
  const total = parTeinte.reduce((s, g) => s + g.poids, 0);
  const retenues: number[] = [];
  for (const [i, g] of [...parTeinte.entries()].sort((x, y) => y[1].poids - x[1].poids)) {
    const loin = retenues.every((r) => Math.min(Math.abs(r - i), 24 - Math.abs(r - i)) > 2);
    if (g.poids > total * 0.06 && loin && retenues.length < 3) retenues.push(i);
  }
  return retenues.map((i) => {
    const { poids, r, v, b } = parTeinte[i]!;
    return `#${[r, v, b]
      .map((c) =>
        Math.round(c / poids)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  });
}
