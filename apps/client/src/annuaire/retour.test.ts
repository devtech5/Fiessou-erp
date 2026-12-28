import { beforeEach, expect, it, vi } from "vitest";

import { estRetour, garderRetour, prendreRetour } from "./retour.ts";

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (c: string) => m.get(c) ?? null,
    setItem: (c: string, v: string) => void m.set(c, v),
    removeItem: (c: string) => void m.delete(c),
  });
});

it("ramène une seule fois à la page quittée", () => {
  garderRetour("/annuaire/recherche?q=béton", 0);
  expect(prendreRetour(1000)).toBe("/annuaire/recherche?q=béton");
  expect(prendreRetour(1000)).toBeNull();
});
it("oublie une connexion abandonnée", () => {
  garderRetour("/annuaire", 0);
  expect(prendreRetour(3_600_000)).toBeNull();
});
it("refuse toute autre adresse", () => {
  for (const a of ["https://pirate.test", "//pirate.test", "/annuaires", "/annuaire\\pirate", "/", null]) expect(estRetour(a)).toBe(false);
  for (const a of ["/annuaire", "/annuaire/abc", "/annuaire?x=1"]) expect(estRetour(a)).toBe(true);
});
