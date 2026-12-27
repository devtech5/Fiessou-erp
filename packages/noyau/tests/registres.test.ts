import { describe, expect, it } from "vitest";

import {
  alerteDe,
  aRegler,
  calculerBeton,
  calculerEquerre,
  gestesPossibles,
  MODULES,
  montantCalcule,
  REGISTRES,
  REGLAGES_DEFAUT,
  refusValeurs,
  rejouer,
  type Valeurs,
} from "../src/index.ts";

const moi = { id: "018f0000-0000-7000-8000-000000000001", nom: "Serge" };
const ficheId = "018f0000-0000-7000-8000-0000000000aa";
const projet = { id: "018f0000-0000-7000-8000-0000000000bb", nom: "Villa" };
let rang = 0;
const op = (type: string, registre: string, corps: object) => ({
  id: String(++rang),
  type,
  faiteLe: rang,
  auteur: null,
  corps: { registre, ficheId, pour: [moi.id], ...corps },
});
const creer = (registre: string, valeurs: Valeurs) => op("fiche.creee", registre, { numero: null, par: moi, valeurs });

describe("registres", () => {
  it("chaque définition se tient : module, champs, registres liés et statuts existent", () => {
    for (const [cle, r] of Object.entries(REGISTRES)) {
      const champ = (c: string | undefined) => c === undefined || r.champs.some((x) => x.cle === c);
      expect(
        MODULES.some((m) => m.cle === r.module),
        cle,
      ).toBe(true);
      expect(new Set(r.champs.map((c) => c.cle)).size, cle).toBe(r.champs.length);
      for (const c of [r.titre, r.montant, r.reglement, r.budget, r.echeance?.champ, r.calcul?.cible, ...(r.sous ?? [])])
        expect(champ(c), `${cle}.${c}`).toBe(true);
      for (const c of r.champs) if (c.genre === "fiche") expect(REGISTRES[c.registre!], `${cle}.${c.cle}`).toBeDefined();
      const statuts = Object.keys(r.statuts ?? {});
      for (const x of [...(r.reglable ?? []), ...Object.values(r.statuts ?? {}).flatMap((x) => x.depuis ?? [])])
        expect(statuts, `${cle}.${x}`).toContain(x);
      // On doit pouvoir atteindre chaque statut : par un bouton, ou par le règlement.
      for (const x of statuts.slice(1))
        expect(Boolean(r.statuts![x]!.geste) || (x === "reglee" && Boolean(r.reglement)), `${cle}.${x}`).toBe(true);
    }
  });

  it("refuse un champ requis vide, un champ inconnu et un total faux", () => {
    const r = REGISTRES.perdiems!;
    const v = { beneficiaire: moi, journalier: 15_000, jours: 3, debut: "2026-12-01", montant: 45_000 };
    expect(montantCalcule(r, v)).toBe(45_000);
    expect(refusValeurs(r, v)).toBeNull();
    expect(refusValeurs(r, { ...v, montant: 50_000 })).toContain("calcul");
    expect(refusValeurs(r, { ...v, debut: "" })).toContain("à partir du");
    expect(refusValeurs(r, { ...v, secret: "x" })).toContain("inconnu");
  });

  it("une dépense de projet ne se règle qu'approuvée, puis se classe seule", () => {
    const base = [creer("depenses_projet", { projet, objet: "Ciment", categorie: "materiaux", montant: 90_000 })];
    const [demandee] = rejouer(base);
    expect(aRegler(demandee!)).toBe(0);
    // L'employé ne s'approuve pas lui-même ; le gérant le peut.
    expect(gestesPossibles(demandee!, { role: "employe", personneId: moi.id })).toEqual([]);
    expect(gestesPossibles(demandee!, { role: "gerant", personneId: "autre" }).map(([c]) => c)).toEqual(["approuvee", "rejetee"]);
    const suite = [...base, op("fiche.statut", "depenses_projet", { statut: "approuvee", note: "" })];
    expect(aRegler(rejouer(suite)[0]!)).toBe(90_000);
    suite.push(op("fiche.reglee", "depenses_projet", { montant: 40_000 }));
    expect(rejouer(suite)[0]).toMatchObject({ statut: "approuvee", regle: 40_000 });
    suite.push(op("fiche.reglee", "depenses_projet", { montant: 50_000 }));
    expect(rejouer(suite)[0]).toMatchObject({ statut: "reglee", regle: 90_000 });
  });

  it("prévient avant l'échéance, et se tait une fois la fiche close", () => {
    const base = [creer("taches", { titre: "Devis", priorite: "haute", echeance: "2026-12-27" })];
    expect(alerteDe(rejouer(base)[0]!, "2026-12-20")).toBeNull();
    expect(alerteDe(rejouer(base)[0]!, "2026-12-29")).toBe(-2);
    expect(alerteDe(rejouer([...base, op("fiche.statut", "taches", { statut: "terminee", note: "" })])[0]!, "2026-12-29")).toBeNull();
  });
});

describe("calculs chantier", () => {
  it("compte les sacs d'une dalle au-dessus, et la diagonale d'un angle droit", () => {
    // 10 m × 5 m × 12 cm = 6 m³, 6,3 avec 5 % de pertes, à 350 kg par m³ : 2 205 kg, soit 45 sacs.
    const b = calculerBeton({ ouvrage: "dalle", longueurMm: 10_000, largeurMm: 5_000, hauteurMm: 120, nombre: 1 }, REGLAGES_DEFAUT);
    expect(b).toMatchObject({ volumeL: 6000, volumeCommandeL: 6300, cimentKg: 2205, sacsCiment: 45 });
    expect(calculerEquerre(3000, 4000, 5030)).toMatchObject({ diagonaleMm: 5000, verdict: "ouvert" });
  });
});
