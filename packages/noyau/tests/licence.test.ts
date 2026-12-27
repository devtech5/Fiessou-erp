import { expect, test } from "vitest";

import {
  accesParMois,
  ajouterMois,
  composerCode,
  ecrireCodeLicence,
  licenceOuverte,
  lireCodeLicence,
  lireLicence,
  OFFRE_DE_DEPART as O,
  prixAcces,
  prixChangement,
  prixLicence,
  prolonger,
  refusAcces,
  schemaOffre,
  SIGNES,
  type Periode,
} from "../src/index.ts";

const JOUR = 86_400_000;
const T0 = Date.UTC(2026, 11, 27);
const an: Periode = { ...prolonger([], { taille: "equipe", mois: 12, inclus: 10, plus: 0 }, T0) };

test("les prix : six mois en valent cinq et demi, un an en vaut dix", () => {
  expect([1, 6, 12].map((d) => prixLicence(O, "solo", d as 1))).toEqual([15_000, 82_500, 150_000]);
  expect(prixLicence(O, "equipe", 12, 5)).toBe(450_000);
  expect(schemaOffre.parse(O)).toEqual(O);
});

test("les utilisateurs en plus coûtent toujours le moins cher possible", () => {
  expect(accesParMois(O, "solo", 2)).toBe(5_000);
  expect(accesParMois(O, "equipe", 5)).toBe(10_000);
  expect(accesParMois(O, "entreprise", 20)).toBe(30_000);
  // Quinze à l'unité et par cinq coûteraient aussi 30 000 F ; vingt-sept mélangent les trois.
  expect(accesParMois(O, "entreprise", 27)).toBe(45_000);
  expect(refusAcces(O, "solo", 2)).toBeNull();
  expect(refusAcces(O, "solo", 3)).toContain("5 utilisateurs");
  expect(refusAcces(O, "entreprise", 900)).toBeNull();
});

test("les mois se comptent au calendrier", () => {
  expect(new Date(ajouterMois(Date.UTC(2027, 0, 31, 9), 1)).toISOString()).toBe("2027-02-28T09:00:00.000Z");
  expect(new Date(ajouterMois(Date.UTC(2026, 11, 15), 12)).toISOString()).toBe("2027-12-15T00:00:00.000Z");
});

test("une prolongation garde les jours restants ; une licence finie repart du jour même", () => {
  const suite = prolonger([an], { taille: "solo", mois: 1, inclus: 3, plus: 0 }, T0 + 30 * JOUR);
  expect(suite.debut).toBe(an.fin);
  // La formule plus petite ne prend effet qu'à son tour.
  expect(lireLicence([an, suite], T0 + 40 * JOUR).periode?.taille).toBe("equipe");
  expect(lireLicence([an, suite], an.fin + 1).periode?.taille).toBe("solo");
  expect(prolonger([an], { taille: "solo", mois: 1, inclus: 3, plus: 0 }, an.fin + 20 * JOUR).debut).toBe(an.fin + 20 * JOUR);
});

test("sept jours de délai, puis lecture seule", () => {
  expect(lireLicence([], T0).etat).toBe("aucune");
  expect(lireLicence([an], an.fin - 1)).toMatchObject({ etat: "active", jours: 1 });
  expect(lireLicence([an], an.fin + 6 * JOUR).etat).toBe("grace");
  const { etat, jusqua } = lireLicence([an], an.fin + 7 * JOUR);
  expect(etat).toBe("lecture");
  expect(licenceOuverte({ licence: { jusqua } }, jusqua! - 1)).toBe(true);
  expect(licenceOuverte({ licence: { jusqua } }, jusqua!)).toBe(false);
  expect(licenceOuverte({ licence: { jusqua: null } }, T0)).toBe(false);
  expect(licenceOuverte({}, T0)).toBe(true);
});

test("changer de formule ou ajouter des utilisateurs : seulement les jours qui restent", () => {
  const dans214 = an.fin - 214 * JOUR;
  expect(prixChangement(O, [an], "entreprise", dans214)).toBe(Math.ceil((150_000 * 214) / 365));
  expect(prixChangement(O, [an], "solo", dans214)).toBe(0);
  expect(prixAcces(O, [an], 5, dans214)).toBe(Math.ceil((100_000 * 214) / 365));
  // Une prolongation déjà payée est comptée elle aussi, en entier.
  const suite = prolonger([an], { taille: "equipe", mois: 1, inclus: 10, plus: 0 }, T0);
  expect(prixAcces(O, [an, suite], 1, dans214)).toBe(Math.ceil((25_000 * 214) / 365 + 2_500));
  expect(prixAcces(O, [an], 5, an.fin + JOUR)).toBe(0);
});

test("le code se relit et attrape toute faute d'un signe", () => {
  const code = composerCode("boutique", "equipe", 12, "7KQ4M9TX2");
  expect(ecrireCodeLicence(code)).toMatch(/^FIES-BTE12-7KQ4M-9TX2.$/);
  expect(lireCodeLicence(` ${ecrireCodeLicence(code).toLowerCase()} `)).toEqual({ code });
  for (let i = 9; i < 18; i++)
    for (const s of SIGNES) {
      if (s === code[i]) continue;
      expect(lireCodeLicence(code.slice(0, i) + s + code.slice(i + 1))).toHaveProperty("erreur");
    }
  // Deux signes voisins inversés.
  expect(lireCodeLicence(code.slice(0, 10) + code[11] + code[10] + code.slice(12))).toHaveProperty("erreur");
  expect(lireCodeLicence("FIES-BT")).toEqual({ erreur: "Un code a 19 signes. Vous en avez tapé 6." });
});
