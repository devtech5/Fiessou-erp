import { describe, expect, it } from "vitest";

import { contraste, palette, schemaReglages, texteSur } from "../src/index.ts";

describe("marque", () => {
  it("garde chaque texte lisible, même avec une couleur mal choisie", () => {
    for (const couleur of ["#ffff00", "#ffffff", "#000000", "#f28c28", "#7f7f7f", "#ff0000", "#0b1d22", "#00ff88"]) {
      const p = palette({ couleur, accent: null });
      expect(contraste(couleur, texteSur(couleur))).toBeGreaterThanOrEqual(4.5);
      const lire = (v: string) => /light-dark\((#\w+), (#\w+)\)/.exec(v)!.slice(1);
      const [action, teinte] = [lire(p.action!), lire(p.teinte!)];
      for (const [i, fond] of ["#ffffff", "#16202b"].entries()) {
        expect(contraste(action[i]!, fond)).toBeGreaterThanOrEqual(4.5);
        expect(contraste(action[i]!, teinte[i]!)).toBeGreaterThanOrEqual(4.5);
      }
      // Le menu : son texte jusqu'en bas du dégradé, et ses titres dans la seconde couleur.
      for (const accent of [null, "#f28c28", "#ffff00", "#0000ff", couleur]) {
        const q = palette({ couleur, accent });
        expect(contraste(q.nuit!, q["sur-ciel"]!)).toBeGreaterThanOrEqual(4.5);
        for (const fond of [couleur, q.nuit!]) expect(contraste(q.or!, fond)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("laisse les couleurs de Fiessou à qui n'a rien choisi", () => expect(palette({ couleur: null, accent: null })).toEqual({}));
  it("refuse un logo qui n'est pas une image simple", () => {
    expect(schemaReglages.safeParse({ logo: "data:image/svg+xml;base64,AAAA" }).success).toBe(false);
    expect(schemaReglages.safeParse({ couleur: "red;}" }).success).toBe(false);
  });
});
