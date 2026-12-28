import { describe, expect, it } from "vitest";

import { partieAMontrer, partieDe } from "./adresses.ts";

describe("Les adresses ouvertes à tous", () => {
  it("mènent chacune à sa partie", () => {
    expect(["/", "/pro", "/pro/", "/annuaire", "/annuaire/recherche"].map(partieDe)).toEqual([
      "arrivee",
      "pro",
      "pro",
      "annuaire",
      "annuaire",
    ]);
  });
  it("laissent les autres à l'application", () => {
    expect(["/inscription", "/connexion", "/produits", "/annuaires"].map(partieDe)).toEqual([null, null, null, null]);
  });
  it("n'arrêtent jamais une personne déjà entrée, ni un lien reçu", () => {
    expect(partieAMontrer("/", "", false)).toBe("arrivee");
    expect(partieAMontrer("/", "", true)).toBeNull();
    expect(partieAMontrer("/", "#invite-1", false)).toBeNull();
    expect(partieAMontrer("/", "#vendre", false)).toBeNull();
  });
  it("restent ouvertes à une personne déjà entrée", () => {
    expect(partieAMontrer("/pro", "#prix", true)).toBe("pro");
    expect(partieAMontrer("/annuaire", "", true)).toBe("annuaire");
  });
});
