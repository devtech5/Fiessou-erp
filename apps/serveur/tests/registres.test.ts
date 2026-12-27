import { beforeAll, describe, expect, it } from "vitest";

import { nouvelId, type Corps, type Valeurs } from "@fiessou/noyau";

import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

type Quelquun = { id: string; nom: string };
const fiche = (registre: string, valeurs: Valeurs, pour: Quelquun[] = [], par: Quelquun | null = null): Corps<"fiche.creee"> => ({
  registre,
  ficheId: nouvelId(),
  pour: pour.map((p) => p.id),
  par,
  valeurs,
});
const tache = (responsable: Quelquun) => ({
  titre: "Relancer la clinique",
  priorite: "haute",
  responsable,
  points: [{ texte: "Appeler", fait: false }],
});

describe("registres", () => {
  it("une tâche n'arrive que chez son responsable, qui la fait avancer", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const mariam = await s.embaucher("Mariam", "employe");
    const clarisse = await s.embaucher("Clarisse", "vendeur");
    const t = fiche("taches", tache(serge.moi), [serge.moi]);
    await expect(s.depot.ajouter("fiche.creee", { ...t, pour: [] })).rejects.toThrow("concernée manque");
    await s.depot.ajouter("fiche.creee", t);
    for (const x of [s, serge, mariam, clarisse]) await x.synchro();
    const lien = { registre: "taches", ficheId: t.ficheId, pour: t.pour };
    for (const x of [mariam, clarisse]) expect((await x.depot.etat(0)).fiches).toEqual([]);
    await serge.depot.ajouter("fiche.point", { ...lien, champ: "points", rang: 0, fait: true });
    await expect(serge.depot.ajouter("fiche.statut", { ...lien, statut: "annulee" })).rejects.toThrow("pas possible");
    await expect(serge.depot.ajouter("fiche.modifiee", { ...lien, valeurs: tache(mariam.moi) })).rejects.toThrow("réservée");
    await serge.depot.ajouter("fiche.statut", { ...lien, statut: "terminee", note: "Rendez-vous pris" });
    await serge.synchro();
    await s.synchro();
    expect((await s.depot.etat(0)).fiches).toMatchObject([
      {
        numero: expect.stringMatching(/^TCH/),
        statut: "terminee",
        valeurs: { points: [{ fait: true }] },
        suivi: [{ auteur: "Serge", texte: "Rendez-vous pris" }],
      },
    ]);
  });

  it("une dépense de projet passe par l'approbation, la caisse et la comptabilité", async () => {
    const s = await societe(app);
    const issa = await s.embaucher("Issa", "employe");
    const nadege = await s.embaucher("Nadège", "comptable");
    const p = fiche("projets", { nom: "Villa Cocody", responsable: issa.moi, budget: 500_000 }, [issa.moi]);
    await s.depot.ajouter("fonds.mouvement", { montant: 1_000_000, de: null, vers: "especes", motif: "Départ" });
    await s.depot.ajouter("fiche.creee", p);
    for (const x of [s, issa]) await x.synchro();
    const valeurs = { projet: { id: p.ficheId, nom: "Villa Cocody" }, objet: "Ciment", categorie: "materiaux", montant: 90_000 };
    const d = fiche("depenses_projet", valeurs, [issa.moi], issa.moi);
    await expect(issa.depot.ajouter("fiche.creee", { ...d, par: nadege.moi })).rejects.toThrow("autre personne");
    await issa.depot.ajouter("fiche.creee", d);
    for (const x of [issa, nadege]) await x.synchro();
    const lien = { registre: "depenses_projet", ficheId: d.ficheId, pour: d.pour };
    const regle = { ...lien, montant: 90_000, moyen: "especes" as const, motif: "Dépenses de projet", libelle: "Ciment" };
    await expect(nadege.depot.ajouter("fiche.reglee", regle)).rejects.toThrow("dépasse");
    await s.synchro();
    await s.depot.ajouter("fiche.statut", { ...lien, statut: "approuvee" });
    for (const x of [s, nadege]) await x.synchro();
    await nadege.depot.ajouter("fiche.reglee", regle);
    await s.depot.ajouter("fiche.reglee", regle);
    for (const x of [nadege, s, issa]) await x.synchro();
    const etat = await s.depot.etat(0);
    // Payée des deux côtés sans réseau : une seule sortie de caisse reste.
    expect(etat.refus).toHaveLength(1);
    expect(etat.bureau!.soldes.find((x) => x.moyen === "especes")!.montant).toBe(910_000);
    expect(etat.fiches.find((f) => f.id === d.ficheId)).toMatchObject({ statut: "reglee", regle: 90_000 });
    expect((await issa.depot.etat(0)).fiches.map((f) => f.registre).sort()).toEqual(["depenses_projet", "projets"]);
  });

  it("chacun atteste le règlement pour lui-même", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const mariam = await s.embaucher("Mariam", "employe");
    const article = fiche("reglement", { titre: "Article 1", texte: "On commence à 8 h.", effet: "2026-12-01" });
    await expect(serge.depot.ajouter("fiche.creee", { ...article, par: serge.moi })).rejects.toThrow("ne permet pas");
    await s.depot.ajouter("fiche.creee", article);
    for (const x of [s, serge]) await x.synchro();
    const lien = { registre: "reglement", ficheId: article.ficheId, pour: [] };
    await expect(serge.depot.ajouter("fiche.lue", { ...lien, personne: mariam.moi })).rejects.toThrow("soi-même");
    await serge.depot.ajouter("fiche.lue", { ...lien, personne: serge.moi });
    await serge.synchro();
    await s.synchro();
    expect((await s.depot.etat(0)).fiches[0]!.lectures).toMatchObject([{ nom: "Serge" }]);
  });
});
