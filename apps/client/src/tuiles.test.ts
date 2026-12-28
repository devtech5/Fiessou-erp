import { describe, expect, it } from "vitest";

import { MODULES } from "@fiessou/noyau";

import { ICONES_PLEINES } from "./icones-pleines.ts";
import { choisir, TUILES } from "./tuiles.ts";

const cles = (choix: string[] | null, modules = MODULES) => choisir(choix, modules).map((m) => m.cle);

describe("Les tuiles de l'accueil", () => {
  it("suivent le choix de la personne, dans son ordre et sans doublon", () => {
    expect(cles(["paie", "contacts", "paie", "caisse"])).toEqual(["paie", "contacts", "caisse"]);
  });
  it("partent d'un choix utile, huit au plus", () => {
    const depart = cles(null);
    expect(depart).toHaveLength(TUILES);
  });
  it("mettent en avant les huit modules d'une entreprise, les employés d'abord", () => {
    const metiers = ["Transport", "Restaurant", "Mobile money"];
    expect(choisir(null, MODULES.filter((m) => !metiers.includes(m.groupe))).map((m) => m.nom)).toEqual([
      "Employés", "CRM", "Ventes", "Facturation", "Comptabilité", "Inventaire", "Achats", "Point de vente",
    ]);
  });
  it("ne montrent jamais un module que la personne n'a plus", () => {
    const permis = MODULES.filter((m) => m.cle !== "paie");
    expect(cles(["paie", "caisse"], permis)).toEqual(["caisse"]);
    expect(cles(["paie"], permis)).toHaveLength(TUILES);
  });
  it("ont chacune leur icône", () => {
    expect(MODULES.filter((m) => !ICONES_PLEINES[m.cle]).map((m) => m.cle)).toEqual([]);
  });
});
