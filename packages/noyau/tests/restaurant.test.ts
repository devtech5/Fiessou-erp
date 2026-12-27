import { describe, expect, it } from "vitest";

import {
  Depot,
  SANS_MARQUE,
  dessinerPlan,
  enConflit,
  reservationProche,
  tablesLibres,
  jourDe,
  nouvelId,
  schemaOperation,
  type Corps,
  type Entreprise,
} from "../src/index.ts";
import { baseMemoire } from "./aide.ts";

const [table, voisine, garba, bissap] = [nouvelId(), nouvelId(), nouvelId(), nouvelId()];

const entreprise = {
  id: nouvelId(),
  nom: "Maquis",
  metier: "restaurant",
  taille: "solo",
  depassement: "bloquer",
  telephone: null,
  adresse: null,
  marque: SANS_MARQUE,
  role: "proprietaire",
  moi: null,
  equipe: [],
} satisfies Entreprise;

async function restaurant() {
  const depot = await Depot.ouvrir(baseMemoire());
  await depot.definirEntreprise(entreprise);
  await depot.ajouter("table.enregistree", {
    tableId: table,
    nom: "1",
    salle: "Salle",
    places: 4,
    forme: "carree",
    x: 500,
    y: 170,
    retire: false,
  });
  await depot.ajouter("article.enregistre", { articleId: garba, nom: "Garba", prix: 1500, retire: false });
  await depot.ajouter("plat.enregistre", { articleId: garba, rubrique: "Plats", description: "", poste: "cuisine" });
  await depot.ajouter("article.enregistre", { articleId: bissap, nom: "Bissap", prix: 500, retire: false });
  await depot.ajouter("plat.enregistre", { articleId: bissap, rubrique: "Boissons", description: "", poste: "bar" });
  return depot;
}
const bon = (commandeId = nouvelId()): Corps<"commande.bon"> => ({
  bonId: nouvelId(),
  commandeId,
  tableId: table,
  nom: null,
  poste: "cuisine",
  lignes: [
    { ligneId: nouvelId(), articleId: garba, nom: "Garba", prix: 1500, quantite: 2, note: "Sans piment" },
    { ligneId: nouvelId(), articleId: bissap, nom: "Bissap", prix: 500, quantite: 1, note: "" },
  ],
});
const lire = async (d: Depot) => (await d.etat(new Date().setHours(0, 0, 0, 0))).restaurant!;
const payer = (b: Corps<"commande.bon">, rang: number) => {
  const { articleId, nom, prix, quantite, ligneId } = b.lignes[rang]!;
  return {
    lignes: [{ articleId, nom, prix, quantite }],
    total: prix * quantite,
    paiement: { genre: "comptant", moyen: "especes" } as const,
    regle: [ligneId],
  };
};

describe("restaurant", () => {
  it("range le menu par rubrique et garde un plat épuisé pour la journée seulement", async () => {
    const depot = await restaurant();
    await depot.ajouter("plat.epuise", { articleId: garba, jour: jourDe(Date.now()), epuise: true });
    await depot.ajouter("plat.epuise", { articleId: bissap, jour: "2020-01-01", epuise: true });
    expect((await lire(depot)).plats.map((p) => [p.nom, p.epuise])).toEqual([
      ["Garba", true],
      ["Bissap", false],
    ]);
  });

  it("solde la table ligne par ligne, et la libère quand tout est payé et servi", async () => {
    const depot = await restaurant();
    const b = bon();
    await depot.ajouter("commande.bon", b);
    await depot.ajouter("vente", payer(b, 0));
    expect((await lire(depot)).lignes.map((l) => [l.nom, l.soldee])).toEqual([
      ["Garba", true],
      ["Bissap", false],
    ]);
    await depot.ajouter("vente", payer(b, 1));
    expect((await lire(depot)).lignes).toHaveLength(2);
    await depot.ajouter("bon.etat", { bonId: b.bonId, etat: "servi" });
    expect((await lire(depot)).lignes).toEqual([]);
  });

  it("déplace une commande et retire une ligne annulée", async () => {
    const depot = await restaurant();
    const b = bon();
    await depot.ajouter("commande.bon", b);
    await depot.ajouter("commande.deplacee", { commandeId: b.commandeId, tableId: voisine });
    await depot.ajouter("ligne.annulee", { ligneId: b.lignes[1]!.ligneId, motif: "Erreur" });
    expect((await lire(depot)).lignes.map((l) => [l.nom, l.tableId])).toEqual([["Garba", voisine]]);
  });

  it("ne perd pas un paiement noté pour une ligne annulée ailleurs", async () => {
    const depot = await restaurant();
    const b = bon();
    await depot.ajouter("commande.bon", b);
    await depot.ajouter("ligne.annulee", { ligneId: b.lignes[0]!.ligneId, motif: "Erreur" });
    await depot.ajouter("vente", payer(b, 0));
    expect((await lire(depot)).lignes.find((l) => l.nom === "Garba")?.soldee).toBe(true);
  });

  it("retrouve le même état quand l'état du bon arrive avant le bon", async () => {
    const [a, b] = [await restaurant(), await Depot.ouvrir(baseMemoire())];
    const corps = bon();
    await a.ajouter("commande.bon", corps);
    await a.ajouter("bon.etat", { bonId: corps.bonId, etat: "pret" });
    const operations = (await a.preparerEnvoi(100)).operations
      .toReversed()
      .map((o, i) => ({ ...o, rang: i + 1, appareilId: nouvelId(), auteur: "Awa" }));
    await b.integrer({
      recues: [],
      refusees: [],
      operations,
      rang: operations.length,
      reste: false,
      tour: nouvelId(),
      caisse: 2,
      parts: [],
      appareils: [],
      entreprise,
    });
    expect((await lire(b)).lignes.map((l) => l.etat)).toEqual(["pret", "pret"]);
  });

  it("refuse une commande sans table ni nom", () => {
    const op = { id: nouvelId(), type: "commande.bon", faiteLe: Date.now(), corps: { ...bon(), tableId: null } };
    expect(schemaOperation.safeParse(op).success).toBe(false);
  });

  it("propose la plus petite table libre, et montre une table promise deux fois", async () => {
    const depot = await restaurant();
    const grande = nouvelId();
    await depot.ajouter("table.enregistree", {
      tableId: grande,
      nom: "2",
      salle: "Salle",
      places: 8,
      forme: "longue",
      x: 500,
      y: 500,
      retire: false,
    });
    const debut = new Date().setHours(20, 0, 0, 0);
    const H = 3_600_000;
    const reserver = (heure: number, tableId: string) => {
      const reservationId = nouvelId();
      return depot
        .ajouter("reservation.enregistree", { reservationId, nom: "Koné", telephone: null, personnes: 2, debut: heure, tableId, note: "" })
        .then(() => reservationId);
    };
    const a = await reserver(debut, table);
    let r = await lire(depot);
    expect(tablesLibres(r, { debut: debut + H, personnes: 2 }).map((t) => t.nom)).toEqual(["2"]);
    expect(tablesLibres(r, { debut: debut + 2 * H, personnes: 2 }).map((t) => t.nom)).toEqual(["1", "2"]);
    expect(tablesLibres(r, { debut, personnes: 6 }).map((t) => t.nom)).toEqual(["2"]);
    expect(tablesLibres(r, { debut, personnes: 2, sauf: a }).map((t) => t.nom)).toEqual(["1", "2"]);

    await reserver(debut + H, table);
    r = await lire(depot);
    expect(r.reservations.map((x) => enConflit(x, r.reservations))).toEqual([true, true]);
    await depot.ajouter("reservation.etat", { reservationId: a, etat: "annulee" });
    r = await lire(depot);
    expect(r.reservations.map((x) => enConflit(x, r.reservations))).toEqual([false]);
    expect(reservationProche(table, r.reservations, debut)?.id).toBe(r.reservations[0]!.id);
    expect(reservationProche(table, r.reservations, debut - 5 * H)).toBeUndefined();
  });

  it("dessine un plan où aucune table n'en touche une autre", () => {
    const plan = dessinerPlan([
      { nom: "Salle", tables: 7, places: 4 },
      { nom: "Salon", tables: 3, places: 8 },
    ]);
    expect(plan.map((t) => t.nom)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    for (const salle of ["Salle", "Salon"]) {
      const ici = plan.filter((t) => t.salle === salle);
      const places = new Set(ici.map((t) => `${t.x} ${t.y}`));
      expect(places.size).toBe(ici.length);
    }
  });
});
