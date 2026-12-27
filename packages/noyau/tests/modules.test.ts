import { describe, expect, it } from "vitest";

import { MODULES, modulesPour, nouvelId, parGroupe, SANS_MARQUE, type Entreprise } from "../src/index.ts";

const entreprise = (partie: Partial<Entreprise>): Entreprise => ({
  id: nouvelId(),
  nom: "Essai",
  metier: "bureau",
  taille: "solo",
  depassement: "bloquer",
  telephone: null,
  adresse: null,
  marque: SANS_MARQUE,
  role: "proprietaire",
  moi: null,
  equipe: [],
  ...partie,
});

describe("modules", () => {
  it("montre plus de modules quand la formule grandit, jamais moins", () => {
    const [solo, equipe, grande] = (["solo", "equipe", "entreprise"] as const).map((taille) =>
      modulesPour(entreprise({ taille })).map((m) => m.cle),
    );
    expect(equipe).toEqual(expect.arrayContaining(solo!));
    expect(grande).toEqual(expect.arrayContaining(equipe!));
    expect(solo!.length).toBeLessThan(grande!.length);
  });
  it("ne range par groupe qu'un menu long, sans perdre un module", () => {
    const court = modulesPour(entreprise({}));
    expect(parGroupe(court)).toEqual([{ groupe: null, modules: court }]);
    const long = parGroupe(MODULES);
    expect(long.length).toBeGreaterThan(1);
    expect(long.flatMap((g) => g.modules)).toHaveLength(MODULES.length);
  });
});
