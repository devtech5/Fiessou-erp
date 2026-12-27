import { useState, type ReactNode } from "react";

import {
  AGGLOS,
  calculerBeton,
  calculerCarrelage,
  calculerEquerre,
  calculerEscalier,
  calculerMaconnerie,
  calculerPente,
  centimetresEnMm,
  DIAMETRES_FER,
  enCentiemes,
  FORMATS_CARRELAGE,
  formatEchelle,
  LIBELLES_CONFORT,
  lireDecimal,
  litresEnM3,
  metresEnMm,
  mm2EnM2,
  mmEnM,
  OUVRAGES_BETON,
  REGLAGES_DEFAUT,
  type Agglo,
  type DiametreFer,
  type OuvrageBeton,
} from "@fiessou/noyau";

import { Champ, Choisir, Lignes } from "./commun.tsx";

const R = REGLAGES_DEFAUT;
const cm = (mm: number) => `${formatEchelle(mm, 1)} cm`;
const n = (v: number) => v.toLocaleString("fr-FR");
type Resultat = [string, string | null][];
type Valeurs = Record<string, string>;

/** Une longueur saisie, ou zéro : la règle de calcul dit alors laquelle manque. */
const m = (v: string | undefined) => metresEnMm(v ?? "") ?? 0;
const c = (v: string | undefined) => centimetresEnMm(v ?? "") ?? 0;
const nombre = (v: string | undefined) => lireDecimal(v ?? "", 0) ?? 0;
const facultatif = (v: string | undefined, lire: (t: string) => number | null) => (v?.trim() ? lire(v) : null);

interface Calcul {
  nom: string;
  /** Clé, libellé, valeur de départ ou liste de choix. */
  champs: [cle: string, nom: string, depart: string | Record<string, string>][];
  calculer: (v: Valeurs) => Resultat;
}

const CALCULS: Record<string, Calcul> = {
  beton: {
    nom: "Béton et fer",
    champs: [
      ["ouvrage", "Ouvrage", OUVRAGES_BETON],
      ["longueur", "Longueur, en m", "10"],
      ["largeur", "Largeur, en m", "5"],
      ["hauteur", "Épaisseur ou hauteur, en cm", "12"],
      ["nombre", "Nombre d’éléments", "1"],
      ["fer", "Diamètre du fer", { "": "Sans compter les barres", ...Object.fromEntries(DIAMETRES_FER.map((d) => [`d${d}`, `${d} mm`])) }],
    ],
    calculer(v) {
      const b = calculerBeton(
        {
          ouvrage: v.ouvrage as OuvrageBeton,
          longueurMm: m(v.longueur),
          largeurMm: m(v.largeur),
          hauteurMm: c(v.hauteur),
          nombre: nombre(v.nombre),
          diametreFer: v.fer ? (Number(v.fer.slice(1)) as DiametreFer) : null,
        },
        R,
      );
      return [
        ["Volume à couler, pertes comprises", litresEnM3(b.volumeCommandeL)],
        ["Ciment", `${n(b.sacsCiment)} sacs de ${R.sacCimentKg} kg`],
        ["Sable", litresEnM3(b.sableL)],
        ["Gravier", litresEnM3(b.gravierL)],
        ["Eau", `${n(b.eauL)} L`],
        ["Fer", b.ferKg > 0 ? `${n(b.ferKg)} kg` : null],
        ["Barres de 12 m", b.barresFer ? n(b.barresFer) : null],
      ];
    },
  },
  maconnerie: {
    nom: "Agglos",
    champs: [
      ["agglo", "Agglo", AGGLOS],
      ["longueur", "Longueur du mur, en m", "12"],
      ["hauteur", "Hauteur du mur, en m", "3"],
      ["ouvertures", "Nombre de portes et fenêtres", "0"],
      ["ol", "Largeur d’une ouverture, en m", "0,9"],
      ["oh", "Hauteur d’une ouverture, en m", "2,1"],
    ],
    calculer(v) {
      const combien = nombre(v.ouvertures);
      const r = calculerMaconnerie(
        {
          agglo: v.agglo as Agglo,
          longueurMm: m(v.longueur),
          hauteurMm: m(v.hauteur),
          ouvertures: combien > 0 ? [{ largeurMm: m(v.ol), hauteurMm: m(v.oh), nombre: combien }] : [],
        },
        R,
      );
      return [
        ["Surface à monter", mm2EnM2(r.surfaceNetteMm2)],
        ["Agglos à commander, casse comprise", n(r.blocs)],
        ["Ciment", `${n(r.sacsCiment)} sacs de ${R.sacCimentKg} kg`],
        ["Sable", litresEnM3(r.sableL)],
        ["Eau", `${n(r.eauL)} L`],
      ];
    },
  },
  carrelage: {
    nom: "Carrelage",
    champs: [
      ["longueur", "Longueur de la pièce, en m", "5"],
      ["largeur", "Largeur de la pièce, en m", "4"],
      ["format", "Format du carreau", Object.fromEntries(FORMATS_CARRELAGE.map((f) => [f.cle, `${f.cle.replace("x", " × ")} cm`]))],
      ["pose", "Pose", { colle: "À la colle", mortier: "Au mortier" }],
      ["portes", "Largeur totale des portes, en m", "0,9"],
    ],
    calculer(v) {
      const f = FORMATS_CARRELAGE.find((x) => x.cle === v.format)!;
      const r = calculerCarrelage(
        {
          longueurMm: m(v.longueur),
          largeurMm: m(v.largeur),
          carreauLongueurMm: f.longueurMm,
          carreauLargeurMm: f.largeurMm,
          parCarton: f.parCarton,
          pose: v.pose as "colle" | "mortier",
          portesMm: m(v.portes),
          plinthes: true,
        },
        R,
      );
      return [
        ["Surface", mm2EnM2(r.surfaceMm2)],
        ["Carreaux, coupes comprises", n(r.carreaux)],
        [`Cartons de ${f.parCarton}`, n(r.cartons)],
        ["Colle", r.sacsColle === null ? null : `${n(r.sacsColle)} sacs de ${R.sacColleKg} kg`],
        ["Ciment", r.sacsCiment === null ? null : `${n(r.sacsCiment)} sacs de ${R.sacCimentKg} kg`],
        ["Sable", r.sableL === null ? null : litresEnM3(r.sableL)],
        ["Plinthes", mmEnM(r.plinthesMm!)],
      ];
    },
  },
  pente: {
    nom: "Pente",
    champs: [
      ["longueur", "Longueur horizontale, en m", "6"],
      ["hauteur", "Hauteur, en m", ""],
      ["pente", "Pente, en %", "2"],
    ],
    calculer(v) {
      const connus = [v.longueur, v.hauteur, v.pente].filter((x) => x?.trim()).length;
      if (connus > 2) throw new Error("Laissez vide la valeur à trouver.");
      const r = calculerPente({
        longueurMm: facultatif(v.longueur, metresEnMm),
        hauteurMm: facultatif(v.hauteur, metresEnMm),
        penteCentiemes: facultatif(v.pente, (t) => lireDecimal(t, 2)),
      });
      return [
        ["Longueur horizontale", mmEnM(r.longueurMm)],
        ["Hauteur", mmEnM(r.hauteurMm)],
        ["Pente", `${enCentiemes(r.penteCentiemes)} %`],
        ["Angle", `${enCentiemes(r.angleCentiemes)}°`],
        ["Longueur le long de la pente", mmEnM(r.rampantMm)],
      ];
    },
  },
  escalier: {
    nom: "Escalier",
    champs: [
      ["hauteur", "Hauteur à franchir, en m", "2,9"],
      ["marche", "Hauteur de marche voulue, en cm", "17"],
      ["recul", "Longueur au sol disponible, en m", ""],
    ],
    calculer(v) {
      const r = calculerEscalier({
        hauteurMm: m(v.hauteur),
        marcheVoulueMm: facultatif(v.marche, centimetresEnMm),
        reculementMm: facultatif(v.recul, metresEnMm),
      });
      return [
        ["Nombre de marches", n(r.marches)],
        ["Hauteur d’une marche", cm(r.hauteurMarcheMm)],
        ["Profondeur d’une marche (giron)", cm(r.gironMm)],
        ["Longueur au sol", mmEnM(r.reculementMm)],
        ["Confort", LIBELLES_CONFORT[r.confort]],
      ];
    },
  },
  equerre: {
    nom: "Angle droit",
    champs: [
      ["a", "Premier côté, en m", "3"],
      ["b", "Deuxième côté, en m", "4"],
      ["d", "Diagonale mesurée, en m", ""],
    ],
    calculer(v) {
      const r = calculerEquerre(m(v.a), m(v.b), facultatif(v.d, metresEnMm));
      const verdict = { droit: "L’angle est droit", ouvert: "Angle trop ouvert", ferme: "Angle trop fermé" };
      return [
        ["Diagonale à trouver", mmEnM(r.diagonaleMm)],
        ["Résultat", r.verdict && verdict[r.verdict]],
        ["Écart", r.ecartMm === null ? null : cm(r.ecartMm)],
      ];
    },
  },
};

/** Tout se calcule sur le téléphone, à chaque frappe, même sans réseau. */
export function Calculs() {
  const [cle, definirCle] = useState("beton");
  return (
    <>
      <h1>Calculs chantier</h1>
      <nav className="pastilles" aria-label="Genre de calcul">
        {Object.entries(CALCULS).map(([k, x]) => (
          <button key={k} aria-pressed={k === cle} onClick={() => definirCle(k)}>
            {x.nom}
          </button>
        ))}
      </nav>
      <UnCalcul key={cle} calcul={CALCULS[cle]!} />
      <p className="doux">
        Dosages et pertes usuels sur les chantiers ivoiriens. Le ferraillage se prend sur le plan : faites confirmer par votre conducteur de
        travaux avant de commander.
      </p>
    </>
  );
}

function UnCalcul({ calcul }: { calcul: Calcul }) {
  const [valeurs, definir] = useState<Valeurs>(() =>
    Object.fromEntries(calcul.champs.map(([k, , d]) => [k, typeof d === "string" ? d : Object.keys(d)[0]!])),
  );
  const changer = (k: string, v: string) => definir((avant) => ({ ...avant, [k]: v }));
  let resultat: ReactNode;
  try {
    resultat = <Lignes lignes={calcul.calculer(valeurs)} />;
  } catch (e) {
    resultat = <p>{(e as Error).message}</p>;
  }
  return (
    <>
      <div className="saisie-calcul">
        {calcul.champs.map(([k, nom, d]) =>
          typeof d === "string" ? (
            <Champ key={k} titre={nom} inputMode="decimal" value={valeurs[k]} onChange={(e) => changer(k, e.target.value)} />
          ) : (
            <Choisir key={k} titre={nom} nom={k} options={d} defaut={valeurs[k]} changer={(v) => changer(k, v)} />
          ),
        )}
      </div>
      <section className="carte resultat" aria-live="polite">
        {resultat}
      </section>
    </>
  );
}
