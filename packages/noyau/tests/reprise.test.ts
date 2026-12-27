import { describe, expect, it } from "vitest";

import { decoderTexte, IMPORTS, lireCsv, lireMontant, preparerImport, type Import } from "../src/index.ts";

const vide = { noms: [], par: null };

describe("import de l'existant", () => {
  it("lit un tableau enregistré par Excel en français", () => {
    expect(lireCsv('\uFEFFNom ; Prix vente\r\n"Colle ""forte"" ; 5 kg";1 250\r\n;\r\n')).toEqual([
      { numero: 2, valeurs: { nom: 'Colle "forte" ; 5 kg', prix_vente: "1 250" } },
    ]);
    expect(decoderTexte(new Uint8Array([0x43, 0x6f, 0x6e, 0xe9]).buffer)).toBe("Coné");
    expect(["1 250 000", "1.250.000 F", "", "12,5", "abc", "-5"].map(lireMontant)).toEqual([1_250_000, 1_250_000, 0, null, null, null]);
  });

  it("chaque modèle passe tel quel, sauf s'il est déjà là", () => {
    for (const genre of Object.keys(IMPORTS) as Import[]) {
      const texte = IMPORTS[genre].modele.map((l) => l.join(";")).join("\n");
      expect(preparerImport(genre, texte, vide), genre).toMatchObject({ lues: 1, anomalies: [] });
      const nom = IMPORTS[genre].modele[1]![0];
      expect(preparerImport(genre, texte, { noms: [nom.toUpperCase()], par: null }), genre).toMatchObject({ lues: 0, connus: [nom] });
    }
  });

  it("reprend une créance, et signale chaque ligne à corriger", () => {
    const r = preparerImport("clients", "nom;telephone;solde\nAli;0700000010;25 000\nAli;;\n;;5\nBa;123;\nCo;;1,5", vide);
    expect(r.operations.map((o) => o.type)).toEqual(["client.enregistre", "credit.repris"]);
    expect(r.anomalies.map((a) => a.ligne)).toEqual([3, 4, 5, 6]);
  });
});
