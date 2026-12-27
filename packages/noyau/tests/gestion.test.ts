import { describe, expect, it } from "vitest";

import {
  ajouterJours,
  BAREME_CI,
  calculerBulletinPaie,
  calculerSolde,
  centiemesDeMinutes,
  etatDuJour,
  feriesDe,
  joursDecomptes,
  moisVoisin,
  optionsDecompte,
  partsFiscalesDe,
  paques,
  REGLAGES_PRESENCES,
  retenueAbsence,
  totaliserPiece,
  type Rh,
} from "../src/index.ts";

describe("calendrier et congés", () => {
  const options = optionsDecompte(REGLAGES_PRESENCES, "2026-12-01", "2027-01-31");

  it("connaît Pâques et passe d'un mois à l'autre", () => {
    expect(paques(2026)).toBe("2026-04-05");
    expect([moisVoisin("2026-01", -1), moisVoisin("2026-12", 1)]).toEqual(["2025-12", "2027-01"]);
    expect(ajouterJours("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("ne compte ni les dimanches ni les fériés", () => {
    // Du lundi 21 décembre au samedi 2 janvier : 12 jours ouvrables, moins Noël et le jour de l'an.
    expect(joursDecomptes("2026-12-21", "2027-01-02", options)).toBe(1000);
  });

  it("calcule un solde sans virgule flottante", () => {
    const solde = calculerSolde({
      depuis: "2025-12-15",
      aujourdhui: "2026-12-27",
      centiemesParMois: 220,
      reprise: 0,
      ajustements: 0,
      pris: 600,
      enAttente: 200,
    });
    expect(solde).toMatchObject({ acquis: 2640, solde: 2040, apresDemandes: 1840 });
    expect(centiemesDeMinutes(120, 540)).toBe(22);
  });

  it("dit l'état de chaque jour, sans traiter d'absent quelqu'un à l'aube", () => {
    const rh: Rh = {
      reglages: REGLAGES_PRESENCES,
      presences: [{ personneId: "a", jour: "2026-12-22", arrivee: "08:40", depart: null, corrige: false }],
      conges: [],
      soldes: {},
    };
    const feries = feriesDe(rh.reglages, [2026]);
    const le = (jour: string, heure = "07:00") => etatDuJour(rh, "a", jour, { jour: "2026-12-28", heure }, feries, null);
    expect(le("2026-12-22")).toMatchObject({ etat: "present", retard: 40 });
    expect(le("2026-12-23").etat).toBe("absent");
    expect(le("2026-12-25")).toEqual({ etat: "ferie", libelle: "Noël" });
    expect(le("2026-12-27").etat).toBe("repos");
    expect([le("2026-12-28").etat, le("2026-12-28", "09:00").etat]).toEqual(["avenir", "absent"]);
  });
});

/** Les mêmes chiffres que les tests de Maria Suite : 300 000 F de base, 25 000 F de transport. */
describe("bulletin de paie", () => {
  const sans = { primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0 };
  const c = calculerBulletinPaie({ salaireBase: 300_000, ...sans, indemnitesNonImposables: 25_000, partsFiscales: 10 }, BAREME_CI);

  it("calcule cotisations, impôt, net et coût", () => {
    expect(c).toMatchObject({
      cnpsSalarie: 18_900,
      cnpsPatronal: 23_100,
      prestationsFamiliales: 4_313,
      accidentTravail: 1_500,
      cmuSalarie: 500,
      impot: 39_000,
      taxesEmployeur: 8_400,
      net: 266_600,
      coutTotal: 362_813,
    });
  });

  it("réduit l'impôt avec la famille, sans le rendre négatif", () => {
    expect([partsFiscalesDe("celibataire", 0), partsFiscalesDe("marie", 2), partsFiscalesDe("marie", 9)]).toEqual([10, 30, 50]);
    expect(calculerBulletinPaie({ salaireBase: 300_000, ...sans, partsFiscales: 20 }, BAREME_CI).impot).toBe(28_000);
    expect(calculerBulletinPaie({ salaireBase: 80_000, ...sans, partsFiscales: 30 }, BAREME_CI).impot).toBe(0);
  });

  it("retient les jours non payés, et tout le salaire pour un mois entier", () => {
    expect(retenueAbsence(260_000, 200, 2600)).toBe(20_000);
    expect(retenueAbsence(333_333, 2600, 2600)).toBe(333_333);
    expect(() => calculerBulletinPaie({ salaireBase: 75_000, ...sans, retenuesDiverses: 90_000 }, BAREME_CI)).toThrow("négatif");
  });
});

it("ajoute la TVA après la remise", () => {
  expect(totaliserPiece([{ prix: 50_000, quantite: 3 }], 10_000, 1800)).toEqual({
    brut: 150_000,
    ht: 140_000,
    taxe: 25_200,
    total: 165_200,
  });
});
