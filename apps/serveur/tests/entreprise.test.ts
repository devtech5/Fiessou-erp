import { beforeAll, describe, expect, it } from "vitest";

import { Depot, nouvelId, type Corps } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

const demande = (demandeur: { id: string; nom: string }, plus: Partial<Corps<"demande.faite">> = {}): Corps<"demande.faite"> => ({
  demandeId: nouvelId(),
  genre: "achat",
  motif: "Carburant, transport",
  montant: 75_000,
  demandeur,
  ...plus,
});
const paiement = (d: Corps<"demande.faite">): Corps<"demande.payee"> => ({
  demandeId: d.demandeId,
  genre: d.genre,
  motif: d.motif,
  montant: d.montant,
  demandeur: d.demandeur,
  moyen: "especes",
});

describe("demandes d'argent", () => {
  it("va de l'employé à la direction, puis à la comptable, et devient une dépense", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe", "Transport");
    const nadege = await s.embaucher("Nadège", "comptable", "Comptabilité");
    const d = demande(serge.moi, { detail: "Livraison Bouaké" });
    await serge.depot.ajouter("demande.faite", d);
    await serge.synchro();
    await s.synchro();
    expect((await s.depot.etat(0)).bureau!.demandes).toMatchObject([
      { demandeur: { nom: "Serge" }, service: "Transport", montant: 75_000, statut: "attente", numero: expect.stringMatching(/^BC/) },
    ]);
    // La comptable ne peut pas payer avant la décision, ni décider elle-même.
    await nadege.synchro();
    await expect(nadege.depot.ajouter("demande.payee", paiement(d))).rejects.toThrow("pas encore approuvé");
    const decision = { demandeId: d.demandeId, demandeur: serge.moi, accord: true };
    await expect(nadege.depot.ajouter("demande.decidee", decision)).rejects.toThrow("accès");

    await s.depot.ajouter("demande.decidee", decision);
    await s.synchro();
    await nadege.synchro();
    await nadege.depot.ajouter("fonds.mouvement", { montant: 200_000, de: null, vers: "especes", motif: "Argent de départ" });
    await nadege.depot.ajouter("demande.payee", paiement(d));
    await nadege.synchro();
    for (const x of [s, serge]) await x.synchro();
    expect((await serge.depot.etat(0)).bureau!.demandes).toMatchObject([{ statut: "payee", moyen: "Espèces", payeePar: "Nadège" }]);
    const chezPatron = await s.depot.etat(0);
    expect(chezPatron.jour.ecritures).toMatchObject([
      { genre: "depense", montant: 75_000, motif: "Carburant, transport", personneId: null },
    ]);
    expect(chezPatron.bureau!.soldes.find((x) => x.moyen === "especes")!.montant).toBe(125_000);
    // L'employé ne reçoit pas les mouvements de la caisse.
    expect((await serge.depot.etat(0)).bureau!.fonds).toEqual([]);
  });

  it("n'accepte qu'une décision et qu'un paiement, même pris hors ligne", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const awa = await s.embaucher("Awa", "gerant");
    const nadege = await s.embaucher("Nadège", "comptable");
    const d = demande(serge.moi);
    await serge.depot.ajouter("demande.faite", d);
    await serge.synchro();
    for (const x of [s, awa]) await x.synchro();
    const decision = (accord: boolean) => ({ demandeId: d.demandeId, demandeur: serge.moi, accord });
    await s.depot.ajouter("demande.decidee", decision(true));
    await awa.depot.ajouter("demande.decidee", decision(false));
    await s.synchro();
    await awa.synchro();
    expect(await awa.depot.etat(0)).toMatchObject({
      refus: [{ raison: "Une décision est déjà prise" }],
      bureau: { demandes: [{ statut: "validee" }] },
    });
    await nadege.synchro();
    await nadege.depot.ajouter("demande.payee", paiement(d));
    await awa.depot.ajouter("demande.payee", paiement(d));
    await nadege.synchro();
    await awa.synchro();
    expect((await awa.depot.etat(0)).jour.depense).toBe(75_000);
  });

  it("ne montre à un employé que ses demandes, et refuse qu'il demande pour un autre", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const mariam = await s.embaucher("Mariam", "employe");
    await mariam.depot.ajouter("demande.faite", demande(mariam.moi, { genre: "avance", motif: "Avance sur salaire" }));
    await mariam.synchro();
    await serge.synchro();
    expect((await serge.depot.etat(0)).bureau!.demandes).toEqual([]);
    expect((await serge.compte()).entreprises).toMatchObject([{ role: "employe", moi: { nom: "Serge", payeeIci: true }, equipe: [] }]);
    await expect(serge.depot.ajouter("demande.faite", demande(mariam.moi))).rejects.toThrow("soi-même");
    // Un appareil modifié, qui ignore son rôle, est refusé par le serveur.
    const pirate = await Depot.ouvrir(baseMemoire());
    await pirate.ajouter("demande.faite", demande(mariam.moi));
    await pirate.ajouter("demande.decidee", { demandeId: nouvelId(), demandeur: serge.moi, accord: true });
    const reponse = await serge.envoyer(await pirate.preparerEnvoi(50));
    expect(reponse.recues).toEqual([]);
    expect(reponse.refusees).toHaveLength(2);
    expect(reponse.operations).toEqual([]);
  });

  it("personne ne valide sa propre demande, sauf le propriétaire", async () => {
    const s = await societe(app);
    const awa = await s.embaucher("Awa", "gerant");
    const d = demande(awa.moi);
    await awa.depot.ajouter("demande.faite", d);
    await expect(awa.depot.ajouter("demande.decidee", { demandeId: d.demandeId, demandeur: awa.moi, accord: true })).rejects.toThrow(
      "son propre bon",
    );
  });
});

describe("avances et visiteurs", () => {
  it("suit une avance jusqu'à sa retenue sur le salaire", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    await s.synchro();
    const d = demande(serge.moi, { genre: "avance", motif: "Avance sur salaire", montant: 50_000 });
    await s.depot.ajouterTout([
      { type: "demande.faite", corps: d },
      { type: "demande.decidee", corps: { demandeId: d.demandeId, demandeur: serge.moi, accord: true } },
      { type: "demande.payee", corps: paiement(d) },
    ]);
    expect(await s.depot.avance(serge.moi.id, 0)).toEqual({ reste: 50_000, retenu: 0 });
    await s.depot.ajouter("avance.retenue", { personne: serge.moi, montant: 20_000 });
    expect(await s.depot.avance(serge.moi.id, 0)).toEqual({ reste: 30_000, retenu: 20_000 });
    await s.synchro();
    expect((await s.depot.etat(0)).refus).toEqual([]);
    await serge.synchro();
    expect((await serge.depot.etat(0)).bureau!.avances).toEqual([{ id: serge.moi.id, nom: "Serge", reste: 30_000 }]);
  });

  it("montre le registre au gardien, et son visiteur à l'employé", async () => {
    const s = await societe(app);
    const adama = await s.embaucher("Adama", "gardien");
    const serge = await s.embaucher("Serge", "employe");
    const mariam = await s.embaucher("Mariam", "employe");
    const visiteId = nouvelId();
    await adama.depot.ajouter("visite.arrivee", { visiteId, nom: "M. Kouassi", hote: serge.moi });
    await adama.synchro();
    for (const x of [serge, mariam]) await x.synchro();
    expect((await serge.depot.etat(0)).bureau!.visites).toMatchObject([{ nom: "M. Kouassi", depart: null }]);
    expect((await mariam.depot.etat(0)).bureau!.visites).toEqual([]);
    await adama.depot.ajouter("visite.depart", { visiteId, hote: serge.moi });
    await adama.synchro();
    await serge.synchro();
    expect((await serge.depot.etat(0)).bureau!.visites[0]!.depart).not.toBeNull();
  });

  it("un employé ne retient aucun article en stock", async () => {
    const s = await societe(app);
    const articleId = nouvelId();
    await s.depot.ajouter("article.enregistre", { articleId, nom: "Ramette", prix: 3000, retire: false });
    await s.depot.ajouter("stock.mouvement", { articleId, ecart: 6, motif: "entree" });
    await s.synchro();
    const serge = await s.embaucher("Serge", "employe");
    for (let i = 0; i < 3; i++) for (const x of [serge, s]) await x.synchro();
    expect((await s.depot.etat(0)).articles[0]!.disponible).toBe(6);
    expect((await serge.depot.etat(0)).articles).toEqual([]);
  });
});
