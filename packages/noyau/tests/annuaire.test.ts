import { describe, expect, it } from "vitest";

import {
  chercher,
  ecrireFiltre,
  lireFiltre,
  lirePlage,
  METIERS,
  normaliserLigne,
  ouverture,
  ouvreLaNuit,
  plageDite,
  RUBRIQUE_DU_METIER,
  SANS_FILTRE,
  schemaPage,
  type Cherchable,
  type Horaires,
  type Plage,
} from "../src/index.ts";

/** Le lundi 5 janvier 2026, à l'heure d'Abidjan. */
const lundi = (h: number, m = 0, jours = 0) => Date.UTC(2026, 0, 5 + jours, h, m);
const semaine = (p: Plage | null, dimanche: Plage | null = null): Horaires => [p, p, p, p, p, p, dimanche];

describe("les horaires", () => {
  it("lisent une journée, une soirée et un jour entier", () => {
    expect(lirePlage("08:00", "17:30")).toEqual([480, 1050]);
    expect(lirePlage("18:00", "02:00")).toEqual([1080, 1560]);
    expect(lirePlage("00:00", "00:00")).toEqual([0, 1440]);
    expect(lirePlage("8h", "17:30")).toBeNull();
    expect([[480, 1050] as const, [1080, 1560] as const, [0, 1440] as const, null].map(plageDite)).toEqual([
      "8 h à 17 h 30",
      "18 h à 2 h",
      "Jour et nuit",
      "Fermé",
    ]);
  });
  it("disent si c'est ouvert, et sinon quand revenir", () => {
    const h = semaine([480, 1050]);
    expect(ouverture(h, lundi(7, 59))).toEqual({ ouvert: false, texte: "Fermé, ouvre à 8 h" });
    expect(ouverture(h, lundi(8))).toEqual({ ouvert: true, texte: "Ouvert jusqu’à 17 h 30" });
    expect(ouverture(h, lundi(17, 30))).toEqual({ ouvert: false, texte: "Fermé, ouvre demain à 8 h" });
    expect(ouverture(h, lundi(18, 0, 5))).toEqual({ ouvert: false, texte: "Fermé, ouvre lundi à 8 h" });
    expect(ouverture(semaine(null), lundi(8))).toEqual({ ouvert: false, texte: "Fermé" });
    expect(ouverture(null, lundi(8))).toBeNull();
  });
  it("prolongent la soirée après minuit, dimanche soir compris", () => {
    const h: Horaires = [null, null, null, null, null, null, [1080, 1560]];
    expect(ouverture(h, lundi(1, 59, 7))).toEqual({ ouvert: true, texte: "Ouvert jusqu’à 2 h" });
    expect(ouverture(h, lundi(2, 0, 7))?.ouvert).toBe(false);
    expect(ouvreLaNuit(h)).toBe(true);
    expect(ouvreLaNuit(semaine([480, 1440]))).toBe(false);
    expect(ouverture(semaine([0, 1440], [0, 1440]), lundi(3))?.texte).toBe("Ouvert jour et nuit");
  });
});

const fiche = (nom: string, partie: Partial<Cherchable> = {}): Cherchable => ({
  id: nom,
  nom,
  slogan: null,
  couleur: null,
  logo: null,
  rubrique: "btp",
  ville: "Abidjan",
  commune: "Cocody",
  horaires: null,
  mots: "",
  ...partie,
});
const FICHES = [
  fiche("Zoum", { rubrique: "livreur", commune: "Yopougon", horaires: semaine([1080, 1560]) }),
  fiche("Savane Agro", { rubrique: "agriculture", ville: "Bouaké", commune: null }),
  fiche("Pierre Bâtiment", { mots: "Gros œuvre Dépannage de climatiseurs" }),
  fiche("Kalao Médical", { rubrique: "sante", commune: "Plateau", horaires: semaine([480, 1080]) }),
];
const trouver = (f: Partial<typeof SANS_FILTRE>, instant = lundi(10)) => chercher(FICHES, { ...SANS_FILTRE, ...f }, instant);
const noms = (f: Partial<typeof SANS_FILTRE>) => trouver(f).cartes.map((c) => c.nom);

describe("la recherche", () => {
  it("range les entreprises avant les commerces", () => {
    expect(noms({})).toEqual(["Kalao Médical", "Pierre Bâtiment", "Savane Agro", "Zoum"]);
  });
  it("filtre par secteur, par ville et par commune", () => {
    expect(noms({ rubrique: "sante" })).toEqual(["Kalao Médical"]);
    expect(noms({ rubrique: "entreprises", lieu: "Abidjan" })).toEqual(["Kalao Médical", "Pierre Bâtiment"]);
    expect(noms({ rubrique: "commerces" })).toEqual(["Zoum"]);
    expect(noms({ lieu: "Bouaké" })).toEqual(["Savane Agro"]);
    expect(noms({ lieu: "Yopougon" })).toEqual(["Zoum"]);
  });
  it("cherche sans accent, dans les services aussi, avec tous les mots", () => {
    expect(noms({ q: "MEDICAL plateau" })).toEqual(["Kalao Médical"]);
    expect(noms({ q: "climatiseur" })).toEqual(["Pierre Bâtiment"]);
    expect(noms({ q: "climatiseur bouake" })).toEqual([]);
  });
  it("garde ce qui est ouvert, maintenant ou la nuit", () => {
    expect(noms({ heure: "maintenant" })).toEqual(["Kalao Médical"]);
    expect(noms({ heure: "nuit" })).toEqual(["Zoum"]);
  });
  it("compte ce qu'un autre choix donnerait, et ne rend jamais les mots cherchés", () => {
    const r = trouver({ rubrique: "sante", lieu: "Abidjan" });
    expect(r.parRubrique).toEqual({ livreur: 1, btp: 1, sante: 1 });
    expect(r.parLieu).toEqual({ Abidjan: 1, Plateau: 1 });
    expect(trouver({}).parLieu).toEqual({ Abidjan: 3, Yopougon: 1, Cocody: 1, Plateau: 1, Bouaké: 1 });
    expect(r.cartes[0]).not.toHaveProperty("mots");
  });
  it("se relit dans l'adresse et ignore ce qui n'existe pas", () => {
    const f = { q: "béton", rubrique: "btp", lieu: "Port-Bouët", heure: "nuit" } as const;
    expect(lireFiltre(new URLSearchParams(ecrireFiltre(f)))).toEqual(f);
    expect(ecrireFiltre(SANS_FILTRE)).toBe("");
    expect(lireFiltre(new URLSearchParams("secteur=toString&ville=constructor&heure=x"))).toEqual(SANS_FILTRE);
  });
});

describe("la page d'une entreprise", () => {
  const page = {
    publiee: true,
    rubrique: "btp",
    ville: "Abidjan",
    commune: "Cocody",
    presentation: "",
    services: [{ nom: "Gros œuvre" }],
    telephone: "+2250700000001",
    whatsapp: null,
    email: null,
    site: "",
    adresse: "",
    repere: null,
    position: null,
    horaires: null,
  };
  const lire = (partie: object) => schemaPage.safeParse({ ...page, ...partie });
  it("complète l'adresse du site et refuse un lien dangereux", () => {
    expect(lire({ site: "exemple.ci" }).data?.site).toBe("https://exemple.ci");
    expect(lire({ site: "" }).data?.site).toBeNull();
    expect(lire({ site: "javascript:alert(1)" }).success).toBe(false);
  });
  it("demande la commune à Abidjan et nulle part ailleurs", () => {
    expect(lire({ commune: null }).success).toBe(false);
    expect(lire({ ville: "Bouaké" }).success).toBe(false);
    expect(lire({ ville: "Bouaké", commune: null }).success).toBe(true);
  });
  it("ne se publie pas sans un moyen de joindre l'entreprise", () => {
    expect(lire({ telephone: null }).success).toBe(false);
    expect(lire({ telephone: null, email: "contact@exemple.ci" }).success).toBe(true);
    expect(lire({ telephone: null, publiee: false }).success).toBe(true);
  });
  it("refuse une position hors du pays et des horaires impossibles", () => {
    expect(lire({ position: { latitude: 48.8, longitude: 2.3 } }).success).toBe(false);
    expect(lire({ horaires: Array(7).fill([600, 500]) }).success).toBe(false);
    expect(lire({ horaires: Array(7).fill([1080, 1560]) }).success).toBe(true);
  });
  it("part d'un secteur pour chaque métier", () => {
    expect(Object.keys(RUBRIQUE_DU_METIER).sort()).toEqual(Object.keys(METIERS).sort());
  });
});

it("un numéro de page accepte la ligne fixe, pas seulement le mobile", () => {
  expect(normaliserLigne("27 22 40 00 00")).toBe("+2252722400000");
  expect(normaliserLigne("+225 21 24 00 00 00")).toBe("+2252124000000");
  expect(normaliserLigne("07 07 00 00 00")).toBe("+2250707000000");
  expect(normaliserLigne("22 40 00 00")).toBeNull();
});
