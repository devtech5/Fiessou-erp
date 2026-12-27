import { describe, expect, it } from "vitest";

import { codeCourtFaible, jugerMotDePasse, niveauDe } from "../src/index.ts";

describe("mot de passe", () => {
  const awa = { nom: "Awa Koné", email: "awakone@exemple.ci" };
  it.each(["court", "motdepasse", "Motdepasse2026", "azerty123", "12345678", "aaaaaaaa", "abcabcabc", "Koné-2026!", "awakone99"])(
    "refuse %s",
    (m) => expect(jugerMotDePasse(m, awa)).not.toBeNull(),
  );
  it.each(["gaz-et-tresses-47", "Le bus 82 passe tard", "tournevis9lune"])("accepte %s", (m) => expect(jugerMotDePasse(m, awa)).toBeNull());
});

it("refuse les codes courts que l'on devine", () => {
  for (const c of ["0000", "7777", "1234", "4321", "1212", "1987", "2026"]) expect(codeCourtFaible(c), c).toBe(true);
  for (const c of ["4827", "9051", "1357", "3190"]) expect(codeCourtFaible(c), c).toBe(false);
});

it("donne la couleur du compte", () => {
  const c = { emailVerifie: true, telephoneVerifie: false, protege: false };
  expect(niveauDe(c)).toBe("rouge");
  expect(niveauDe({ ...c, telephoneVerifie: true })).toBe("orange");
  expect(niveauDe({ ...c, telephoneVerifie: true, protege: true })).toBe("vert");
});
