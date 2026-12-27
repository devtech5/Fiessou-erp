import { describe, expect, it } from "vitest";

import { MODULES } from "@fiessou/noyau";

import { classer } from "./habitudes.ts";

const cles = (ouverts: string[], modules = MODULES) => classer(ouverts, modules).map((m) => m.cle);

describe("Vos habitudes", () => {
  it("met les plus ouverts d'abord, sans doublon, cinq au plus", () => {
    const lu = cles(["paie", "contacts", "paie", "caisse", "paie", "contacts"]);
    expect(lu.slice(0, 3)).toEqual(["paie", "contacts", "caisse"]);
    expect(lu).toHaveLength(5);
    expect(new Set(lu).size).toBe(5);
  });
  it("laisse les réglages dans le menu", () => {
    expect(cles(["parametres", "parametres"])).not.toContain("parametres");
  });
  it("ne montre jamais un module que la personne n'a plus", () => {
    const permis = MODULES.filter((m) => m.cle !== "paie");
    expect(cles(["paie", "paie"], permis)).not.toContain("paie");
  });
});
