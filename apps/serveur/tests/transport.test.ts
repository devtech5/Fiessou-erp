import { beforeAll, describe, expect, it } from "vitest";

import { aEncaisser, nouvelId, type Valeurs } from "@fiessou/noyau";

import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

const client = { id: nouvelId(), nom: "Hôtel" };
const course = (conducteur: { id: string; nom: string }): Valeurs => ({
  client,
  depart: "Aéroport",
  arrivee: "Plateau",
  date: "2026-12-21",
  heure: "10:00",
  categorie: "berline",
  prix: 10_000,
  conducteur,
});

describe.each(["solo", "equipe"] as const)("transport en formule %s", (taille) => {
  it("le chauffeur ne reçoit que ses courses, les avance et encaisse", async () => {
    const s = await societe(app, { metier: "transport", taille });
    const moussa = await s.embaucher("Moussa", "employe");
    const yves = await s.embaucher("Yves", "employe");
    const desire = await s.embaucher("Désiré", "vendeur");
    const lien = { registre: "courses", ficheId: nouvelId(), pour: [moussa.moi.id, desire.moi.id] };
    await desire.depot.ajouter("client.enregistre", { clientId: client.id, nom: client.nom, telephone: null, retire: false });
    await desire.depot.ajouter("fiche.creee", { ...lien, par: desire.moi, valeurs: course(moussa.moi) });
    for (const x of [desire, moussa, yves]) await x.synchro();
    const siennes = async (x: typeof moussa) => (await x.depot.etat(0)).fiches;
    expect(await siennes(yves)).toEqual([]);
    expect(await siennes(moussa)).toMatchObject([{ numero: expect.stringMatching(/^VTC/), statut: "a_faire" }]);
    // Un chauffeur ne crée pas de course, ne change pas un prix et n'annule pas.
    await expect(moussa.depot.ajouter("fiche.modifiee", { ...lien, valeurs: { ...course(moussa.moi), prix: 1 } })).rejects.toThrow(
      "réservée",
    );
    await expect(moussa.depot.ajouter("fiche.statut", { ...lien, statut: "annulee" })).rejects.toThrow("pas possible");
    for (const statut of ["en_route", "a_bord"]) await moussa.depot.ajouter("fiche.statut", { ...lien, statut });
    const recu = { ...lien, client, montant: 10_000, libelle: "Course" };
    await expect(moussa.depot.ajouter("fiche.encaissee", { ...recu, paiement: { genre: "credit" } })).rejects.toThrow("bureau");
    const ticket = await moussa.depot.ajouter("fiche.encaissee", { ...recu, paiement: { genre: "comptant", moyen: "especes" } });
    expect(await moussa.depot.ticket(ticket)).toMatchObject({ total: 10_000, numero: expect.any(String) });
    await expect(
      moussa.depot.ajouter("fiche.encaissee", { ...recu, montant: 1, paiement: { genre: "comptant", moyen: "especes" } }),
    ).rejects.toThrow("dépasse");
    await moussa.depot.ajouter("fiche.statut", { ...lien, statut: "terminee" });
    for (const x of [moussa, s]) await x.synchro();
    const etat = await s.depot.etat(0);
    expect(etat.fiches).toMatchObject([{ statut: "terminee", encaissements: [{ montant: 10_000, auteur: "Moussa" }] }]);
    expect(aEncaisser(etat.fiches[0]!)).toBe(0);
    expect(etat.jour.encaisse).toBe(10_000);
    await expect(s.depot.ajouter("fiche.retiree", lien)).rejects.toThrow("déjà payé");
  });

  it("une course confiée à un autre quitte le premier chauffeur", async () => {
    const s = await societe(app, { metier: "transport", taille });
    const moussa = await s.embaucher("Moussa", "employe");
    const yves = await s.embaucher("Yves", "employe");
    const lien = { registre: "courses", ficheId: nouvelId() };
    await s.depot.ajouter("client.enregistre", { clientId: client.id, nom: client.nom, telephone: null, retire: false });
    await s.depot.ajouter("fiche.creee", { ...lien, pour: [moussa.moi.id], par: null, valeurs: course(moussa.moi) });
    for (const x of [s, moussa]) await x.synchro();
    expect((await moussa.depot.etat(0)).fiches).toHaveLength(1);
    await expect(moussa.depot.ajouter("fiche.quittee", { ...lien, pour: [yves.moi.id] })).rejects.toThrow("réservée");
    await s.depot.ajouter("fiche.modifiee", { ...lien, pour: [yves.moi.id], valeurs: course(yves.moi), numero: null, statut: "a_faire" });
    await s.depot.ajouter("fiche.quittee", { ...lien, pour: [moussa.moi.id] });
    for (const x of [s, moussa, yves]) await x.synchro();
    expect((await moussa.depot.etat(0)).fiches).toEqual([]);
    expect((await yves.depot.etat(0)).fiches).toHaveLength(1);
    expect((await s.depot.etat(0)).fiches).toHaveLength(1);
  });
});
