import { describe, expect, it } from "vitest";

import {
  aEncaisser,
  bilanTransport,
  chiffrer,
  confier,
  gestesPossibles,
  joursDeLocation,
  majorationVaut,
  occupations,
  prevueLe,
  prixLocation,
  rejouer,
  repetitions,
  trajetVoisin,
  type Fiche,
  type Trajet,
  type Valeurs,
} from "../src/index.ts";

let rang = 0;
const uuid = (n: number) => `018f0000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [moussa, yves] = [
  { id: uuid(1), nom: "Moussa" },
  { id: uuid(2), nom: "Yves" },
];
const client = { id: uuid(9), nom: "Hôtel" };
const op = (type: string, ficheId: string, registre: string, corps: object) => ({
  id: String(++rang).padStart(6, "0"),
  type,
  faiteLe: rang,
  auteur: null,
  corps: { registre, ficheId, pour: [moussa.id], ...corps },
});
const creer = (registre: string, valeurs: Valeurs, id = uuid(100 + ++rang)) =>
  op("fiche.creee", id, registre, { numero: null, par: null, valeurs });
const fiche = (registre: string, valeurs: Valeurs) => rejouer([creer(registre, valeurs)])[0]!;

const trajet: Trajet = {
  usage: "courses",
  categorie: "berline",
  depart: "Aéroport",
  arrivee: "Plateau",
  jour: "2026-12-21",
  heure: "10:00",
  distance: 12,
  allerRetour: false,
  passagers: 1,
  supplements: [],
};
const auKm = fiche("prix_km", { categorie: "berline", usage: "courses", prix: 500 });
const nuit = fiche("majorations", { nom: "Nuit", mode: "pourcent", valeur: 25, jours: "tous", debut: "22:00", fin: "06:00" });
const siege = fiche("supplements", { nom: "Siège", prix: 2000, mode: "fixe" });
const repas = fiche("supplements", { nom: "Repas", prix: 1500, mode: "passager" });
const forfait = fiche("forfaits", {
  nom: "Aéroport, Plateau",
  depart: "Aeroport",
  arrivee: "PLATEAU",
  categorie: "berline",
  usage: "courses",
  prix: 10_000,
});
const course = (v: Valeurs = {}): Valeurs => ({
  client,
  depart: "A",
  arrivee: "B",
  date: "2026-12-21",
  heure: "10:00",
  categorie: "berline",
  prix: 6000,
  ...v,
});

describe("prix d'une course", () => {
  it("compte le kilomètre, la majoration de nuit et les suppléments", () => {
    expect(chiffrer(trajet, [auKm, nuit])!.total).toBe(6000);
    expect(chiffrer({ ...trajet, heure: "23:30" }, [auKm, nuit])!.total).toBe(7500);
    const supplements = [
      { id: siege.id, nombre: 2 },
      { id: repas.id, nombre: 1 },
    ];
    expect(chiffrer({ ...trajet, passagers: 3, supplements }, [auKm, siege, repas])!.total).toBe(6000 + 4000 + 4500);
  });

  it("le forfait remplace le kilomètre, dans les deux sens et sans accents", () => {
    expect(chiffrer({ ...trajet, heure: "23:30" }, [auKm, nuit, forfait])!.total).toBe(10_000);
    expect(chiffrer({ ...trajet, depart: "plateau", arrivee: "aéroport", distance: 0 }, [forfait])!.total).toBe(10_000);
    expect(chiffrer({ ...trajet, categorie: "van" }, [forfait])).toBeNull();
  });

  it("l'aller-retour compte deux trajets moins 10 %, en francs entiers", () => {
    const devis = chiffrer({ ...trajet, distance: 7, allerRetour: true }, [auKm])!;
    expect(devis.total).toBe(6300);
    expect(devis.lignes.reduce((s, l) => s + l.montant, 0)).toBe(devis.total);
  });

  it("ne propose rien sans tarif ni distance", () => {
    expect(chiffrer(trajet, [])).toBeNull();
    expect(chiffrer({ ...trajet, distance: 0 }, [auKm])).toBeNull();
  });

  it("une plage de nuit passe minuit, le week-end se reconnaît", () => {
    const v = { jours: "tous", debut: "22:00", fin: "06:00" };
    expect(["05:59", "06:00", "21:59", "22:00"].map((h) => majorationVaut(v, "2026-12-21", h))).toEqual([true, false, false, true]);
    // Le 26 décembre 2026 est un samedi.
    expect(majorationVaut({ jours: "weekend" }, "2026-12-26", "10:00")).toBe(true);
    expect(majorationVaut({ jours: "weekend" }, "2026-12-25", "10:00")).toBe(false);
  });
});

describe("location", () => {
  const v = { jour: 10_000, semaine: 60_000, mois: 200_000 };
  it("prend le meilleur prix, sans jamais dépasser le palier suivant", () => {
    expect([1, 5, 6, 7, 8, 30, 31].map((j) => prixLocation(j, v))).toEqual([10_000, 50_000, 60_000, 60_000, 70_000, 200_000, 210_000]);
    expect(prixLocation(28, v)).toBe(200_000);
    expect(prixLocation(10, { jour: 10_000, semaine: null, mois: null })).toBe(100_000);
  });
  it("un jour entamé est dû", () => {
    const h = 3_600_000;
    expect([1 * h, 24 * h, 25 * h].map((d) => joursDeLocation(0, d))).toEqual([1, 1, 2]);
  });
  it("voit une location et une indisponibilité, mais pas une location annulée", () => {
    const vehicule = { id: uuid(50), nom: "Duster" };
    const loc = (date: string, fin: string) =>
      creer("locations", { client, permis: "x", vehicule, date, heure: "09:00", fin, heure_fin: "09:00", prix: 1 });
    const [a, b] = [loc("2026-12-10", "2026-12-12"), loc("2026-12-20", "2026-12-22")];
    const fiches = rejouer([
      a,
      b,
      op("fiche.statut", b.corps.ficheId, "locations", { statut: "annulee", note: "" }),
      creer("indisponibilites", { vehicule, motif: "panne", date: "2026-12-15", fin: "2026-12-15" }),
    ]);
    const pris = (d: string, f: string) => occupations(vehicule.id, new Date(d).getTime(), new Date(f).getTime(), fiches).length;
    expect(pris("2026-12-12T09:00", "2026-12-14T09:00")).toBe(0);
    expect(pris("2026-12-12T08:00", "2026-12-14T09:00")).toBe(1);
    expect(pris("2026-12-15T18:00", "2026-12-16T09:00")).toBe(1);
    expect(pris("2026-12-20T09:00", "2026-12-21T09:00")).toBe(0);
  });
});

describe("chauffeurs et suivi", () => {
  const chauffeur = fiche("chauffeurs", { nom: "Moussa", conducteur: moussa, activite: "deux", categorie: "berline", vehicule: "Corolla" });
  it("affecter remplit le compte et le véhicule, retirer les vide", () => {
    const v = confier(course(), chauffeur);
    expect(v).toMatchObject({ chauffeur: { id: chauffeur.id }, conducteur: moussa, vehicule: "Corolla" });
    expect(confier(v, undefined)).toMatchObject({ chauffeur: null, conducteur: null, vehicule: null });
  });
  it("signale deux trajets à moins d'une heure", () => {
    const f = fiche("courses", confier(course(), chauffeur));
    const quand = (heure: string) => prevueLe({ valeurs: course({ heure }) });
    expect(trajetVoisin(chauffeur.id, quand("10:59"), [f])).toBe(f);
    expect(trajetVoisin(chauffeur.id, quand("11:00"), [f])).toBeUndefined();
    expect(trajetVoisin(chauffeur.id, quand("10:00"), [f], f.id)).toBeUndefined();
  });
  it("répète une course les jours choisis", () => {
    expect(repetitions("2026-12-21", "2027-01-01", [1, 5])).toEqual(["2026-12-21", "2026-12-25", "2026-12-28", "2027-01-01"]);
    expect(repetitions("2026-12-21", "2026-12-20", [1])).toEqual([]);
  });
  it("le chauffeur avance sa course sans pouvoir l'annuler", () => {
    const f = fiche("courses", course({ conducteur: moussa }));
    const gestes = (role: "employe" | "vendeur", p: { id: string }) => gestesPossibles(f, { role, personneId: p.id }).map(([c]) => c);
    expect(gestes("employe", moussa)).toEqual(["en_route", "terminee"]);
    expect(gestes("employe", yves)).toEqual([]);
    expect(gestes("vendeur", yves)).toContain("annulee");
  });
  it("une course reprise à un chauffeur disparaît chez lui, et reste au bureau", () => {
    const c = creer("courses", course({ conducteur: moussa }));
    const suite = [
      c,
      op("fiche.modifiee", c.corps.ficheId, "courses", {
        pour: [yves.id],
        valeurs: course({ conducteur: yves }),
        numero: null,
        statut: "a_faire",
      }),
      op("fiche.quittee", c.corps.ficheId, "courses", {}),
    ];
    expect(rejouer([suite[0]!, suite[2]!], { role: "employe", personneId: moussa.id })).toEqual([]);
    expect(rejouer(suite, { role: "vendeur", personneId: null })).toMatchObject([{ pour: [yves.id] }]);
  });
});

it("le bilan écarte les annulées et ne compte pas un crédit comme encaissé", () => {
  const [a, b, c] = [creer("courses", course()), creer("courses", course({ prix: 4000 })), creer("courses", course())];
  const payer = (f: { corps: { ficheId: string } }, montant: number, paiement: object) =>
    op("fiche.encaissee", f.corps.ficheId, "courses", { numero: null, client, montant, libelle: "x", paiement });
  const fiches: Fiche[] = rejouer([
    a,
    b,
    c,
    payer(a, 5000, { genre: "comptant", moyen: "wave" }),
    payer(b, 4000, { genre: "credit" }),
    op("fiche.statut", c.corps.ficheId, "courses", { statut: "annulee", note: "" }),
  ]);
  expect(fiches.map(aEncaisser)).toEqual([1000, 0, 0]);
  const bilan = bilanTransport("2026-12", fiches);
  expect(bilan).toMatchObject({ montant: 10_000, encaisse: 5000, parChauffeur: [{ nom: "Sans chauffeur", nombre: 2 }] });
  expect(bilan.parActivite[0]).toMatchObject({ nombre: 2, annulees: 1 });
  expect(bilanTransport("2026-11", fiches).montant).toBe(0);
});
