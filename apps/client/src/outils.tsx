import { useRef, useState } from "react";

import type { Etat, Enseigne } from "@fiessou/noyau";

import type { Vue } from "./magasin.ts";

export interface PropsEcran {
  etat: Etat;
  vue: Vue;
  /** Ce qui suit le premier tiret dans l'adresse, par exemple l'identifiant d'une table. */
  argument?: string;
  /** Logo et couleurs de l'entreprise ouverte. */
  enseigne?: Enseigne | null;
}

/** Lance une action une seule fois à la fois et garde son message d'erreur. */
export function useAction() {
  const occupe = useRef(false);
  const [enCours, definirEnCours] = useState(false);
  const [erreur, definirErreur] = useState<string | null>(null);
  const lancer = async (action: () => Promise<unknown>) => {
    if (occupe.current) return;
    occupe.current = true;
    definirEnCours(true);
    definirErreur(null);
    try {
      await action();
    } catch (e) {
      definirErreur((e as Error).message);
    } finally {
      occupe.current = false;
      definirEnCours(false);
    }
  };
  return { enCours, erreur, lancer };
}

export const Erreur = ({ texte }: { texte: string | null }) =>
  texte ? (
    <p className="message" role="alert">
      {texte}
    </p>
  ) : null;

export const sansAccent = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** « Awa Kouadio » donne AK. */
export const initiales = (nom: string) =>
  nom
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join("");

/** « +2250700000011 » se lit +225 07 00 00 00 11. Un autre pays reste tel quel. */
export const telephoneLisible = (t: string) => (/^\+225\d{10}$/.test(t) ? `+225 ${t.slice(4).match(/../g)!.join(" ")}` : t);

/** Lit un nombre entier tapé avec ou sans espaces. */
export const entier = (texte: FormDataEntryValue | null) => Number(String(texte ?? "").replace(/\D/g, "")) || 0;

export const heure = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const date = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/** Regroupe en gardant l'ordre d'arrivée. */
export function grouper<T>(liste: readonly T[], cle: (e: T) => string): [string, T[]][] {
  const groupes = new Map<string, T[]>();
  for (const e of liste) {
    const groupe = groupes.get(cle(e));
    if (groupe) groupe.push(e);
    else groupes.set(cle(e), [e]);
  }
  return [...groupes];
}

/** Propose un tableau à enregistrer, qui s'ouvre dans Excel. */
export function telechargerCsv(nom: string, contenu: string) {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([contenu], { type: "text/csv" }));
  lien.download = `${nom}.csv`;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 10_000);
}
