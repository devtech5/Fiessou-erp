import { beforeAll, describe, expect, it } from "vitest";

import { ajouterJours, BAREME_CI, Depot, jourDe, nouvelId, preparerBulletin, totaliserPiece, type Corps } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

const aujourdhui = jourDe(Date.now());
const dans = (n: number) => ajouterJours(aujourdhui, n);
type Quelquun = { id: string; nom: string };
const conge = (demandeur: Quelquun, plus: Partial<Corps<"conge.demande">> = {}): Corps<"conge.demande"> => ({
  congeId: nouvelId(),
  genre: "conge",
  nature: "paye",
  motif: "Congé payé",
  debut: dans(10),
  fin: dans(16),
  demandeur,
  ...plus,
});
const contrat = (personne: Quelquun): Corps<"contrat.enregistre"> => ({
  personne,
  type: "cdi",
  embauche: "2024-01-15",
  situation: "celibataire",
  enfants: 0,
  salaire: 300_000,
  transport: 25_000,
});

describe("présences et congés", () => {
  it("l'employé note son arrivée, le gardien celle des autres, seule la direction corrige", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const mariam = await s.embaucher("Mariam", "employe");
    const adama = await s.embaucher("Adama", "gardien");
    await serge.depot.ajouter("presence.notee", { personne: serge.moi, sens: "arrivee" });
    await expect(serge.depot.ajouter("presence.notee", { personne: mariam.moi, sens: "arrivee" })).rejects.toThrow("sa propre présence");
    const correction = { jour: aujourdhui, heure: "07:30", motif: "Oubli" };
    await expect(serge.depot.ajouter("presence.notee", { personne: serge.moi, sens: "arrivee", correction })).rejects.toThrow("direction");
    await adama.depot.ajouter("presence.notee", { personne: mariam.moi, sens: "arrivee" });
    for (const x of [serge, adama, s]) await x.synchro();
    await s.depot.ajouter("presence.notee", { personne: serge.moi, sens: "arrivee", correction });
    await s.synchro();
    for (const x of [serge, mariam]) await x.synchro();
    expect((await s.depot.etat(Date.now())).rh!.presences).toHaveLength(2);
    // Chacun ne voit que la sienne, corrigée comprise.
    expect((await serge.depot.etat(Date.now())).rh!.presences).toEqual([
      { personneId: serge.moi.id, jour: aujourdhui, arrivee: "07:30", depart: null, corrige: true },
    ]);
    expect((await mariam.depot.etat(Date.now())).rh!.presences).toHaveLength(1);
  });

  it("une demande de congé se décide une fois, et entame le solde", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const awa = await s.embaucher("Awa", "gerant");
    await s.synchro();
    await s.depot.ajouter("contrat.enregistre", contrat(serge.moi));
    await expect(awa.depot.ajouter("contrat.enregistre", contrat(serge.moi))).rejects.toThrow("accès");
    const c = conge(serge.moi);
    await serge.depot.ajouter("conge.demande", c);
    await expect(serge.depot.ajouter("conge.demande", conge(serge.moi, { debut: dans(16), fin: dans(18) }))).rejects.toThrow(
      "déjà ces dates",
    );
    for (const x of [serge, s, awa]) await x.synchro();
    const decision = (accord: boolean) => ({ congeId: c.congeId, demandeur: serge.moi, accord });
    await awa.depot.ajouter("conge.decide", decision(true));
    await s.depot.ajouter("conge.decide", decision(false));
    for (const x of [awa, s, serge]) await x.synchro();
    const chezPatron = await s.depot.etat(Date.now());
    expect(chezPatron.refus).toMatchObject([{ raison: "Une décision est déjà prise" }]);
    const { rh } = await serge.depot.etat(Date.now());
    expect(rh!.conges).toMatchObject([{ statut: "accorde", decidePar: "Awa", numero: expect.stringMatching(/^C/) }]);
    expect(rh!.soldes[serge.moi.id]!.pris).toBeGreaterThan(300);

    // Une permission de quelques heures : la direction dit comment elle compte.
    const p = conge(serge.moi, { genre: "permission", nature: null, motif: "Rendez-vous médical", debut: dans(3), fin: dans(3) });
    await expect(serge.depot.ajouter("conge.demande", p)).rejects.toThrow("heure de départ");
    await serge.depot.ajouter("conge.demande", { ...p, heureDebut: "10:00", heureFin: "12:00" });
    await serge.synchro();
    await awa.synchro();
    const accord = { congeId: p.congeId, demandeur: serge.moi, accord: true };
    await expect(awa.depot.ajouter("conge.decide", accord)).rejects.toThrow("compté");
    await awa.depot.ajouter("conge.decide", { ...accord, traitement: "payee" });
  });
});

describe("paie", () => {
  it("établit un bulletin, retient l'avance et le jour non payé, puis le paie une seule fois", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const nadege = await s.embaucher("Nadège", "comptable");
    await s.synchro();
    await s.depot.ajouter("contrat.enregistre", contrat(serge.moi));
    await s.depot.ajouter("fonds.mouvement", { montant: 1_000_000, de: null, vers: "banque", motif: "Départ" });
    const av = { demandeId: nouvelId(), genre: "avance" as const, motif: "Avance sur salaire", montant: 40_000, demandeur: serge.moi };
    const nonPayee = conge(serge.moi, {
      genre: "absence",
      nature: null,
      motif: "Raison personnelle",
      debut: "2026-11-03",
      fin: "2026-11-03",
    });
    await s.depot.ajouterTout([
      { type: "demande.faite", corps: av },
      { type: "demande.decidee", corps: { demandeId: av.demandeId, demandeur: serge.moi, accord: true } },
      { type: "demande.payee", corps: { ...av, moyen: "banque" } },
      { type: "conge.demande", corps: nonPayee },
      { type: "conge.decide", corps: { congeId: nonPayee.congeId, demandeur: serge.moi, accord: true, traitement: "non_payee" } },
    ]);
    await s.synchro();
    await nadege.synchro();
    const { rh, paie } = await nadege.depot.etat(Date.now());
    const b = preparerBulletin(nouvelId(), "2026-11", paie!.contrats[0]!, "Chauffeur", rh!, BAREME_CI, [], 40_000);
    // Novembre 2026 : 25 jours ouvrables du lundi au samedi, moins la Toussaint et la journée de la paix, tombées un dimanche.
    expect(b).toMatchObject({ joursMois: 2500, joursNonPayes: 100, retenueAbsence: 12_000 });
    await expect(nadege.depot.ajouter("bulletin.etabli", { ...b, calcul: { ...b.calcul, net: b.calcul.net + 1 } })).rejects.toThrow(
      "pas juste",
    );
    await nadege.depot.ajouter("bulletin.etabli", b);
    await nadege.synchro();
    await s.synchro();
    const regle = {
      bulletinId: b.bulletinId,
      personne: serge.moi,
      mois: b.mois,
      montant: b.calcul.net,
      avance: 40_000,
      moyen: "banque" as const,
    };
    await expect(nadege.depot.ajouter("bulletin.paye", { ...regle, montant: 1 })).rejects.toThrow("ne correspond pas");
    await nadege.depot.ajouter("bulletin.paye", regle);
    await s.depot.ajouter("bulletin.paye", regle);
    for (const x of [nadege, s, serge]) await x.synchro();
    const etat = await s.depot.etat(0);
    expect(etat.refus).toMatchObject([{ raison: "Ce bulletin est déjà payé" }]);
    expect(etat.bureau!.avances).toEqual([]);
    expect(etat.bureau!.soldes.find((x) => x.moyen === "banque")!.montant).toBe(1_000_000 - 40_000 - b.calcul.net);
    expect((await serge.depot.etat(0)).paie!.bulletins).toMatchObject([{ mois: "2026-11", payeLe: expect.any(Number) }]);
    await expect(
      nadege.depot.ajouter("bulletin.annule", { bulletinId: b.bulletinId, personne: serge.moi, raison: "Erreur" }),
    ).rejects.toThrow("mois suivant");
  });

  it("personne ne voit la paie d'un autre, ni ne fait la sienne", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    const nadege = await s.embaucher("Nadège", "comptable");
    await s.synchro();
    for (const p of [serge, nadege]) await s.depot.ajouter("contrat.enregistre", contrat(p.moi));
    await s.synchro();
    for (const p of [serge, nadege]) await p.synchro();
    expect((await serge.depot.etat(0)).paie!.contrats).toMatchObject([{ personne: { nom: "Serge" } }]);
    const { rh, paie } = await nadege.depot.etat(0);
    const sien = paie!.contrats.find((c) => c.personne.id === nadege.moi.id)!;
    await expect(
      nadege.depot.ajouter("bulletin.etabli", preparerBulletin(nouvelId(), "2026-11", sien, "Comptable", rh!, BAREME_CI, [])),
    ).rejects.toThrow("sa propre paie");
    // Un appareil modifié est refusé par le serveur.
    const pirate = await Depot.ouvrir(baseMemoire());
    await pirate.ajouter("bulletin.etabli", preparerBulletin(nouvelId(), "2026-11", sien, "Comptable", rh!, BAREME_CI, []));
    await pirate.ajouter("contrat.enregistre", { ...contrat(serge.moi), salaire: 900_000 });
    expect((await nadege.envoyer(await pirate.preparerEnvoi(50))).refusees).toHaveLength(2);
  });
});

describe("devis et factures", () => {
  it("un devis devient une facture, que le client règle en deux fois", async () => {
    const s = await societe(app);
    const clarisse = await s.embaucher("Clarisse", "vendeur");
    const serge = await s.embaucher("Serge", "employe");
    const client = { id: nouvelId(), nom: "Clinique des Palmes" };
    const articleId = nouvelId();
    await s.depot.ajouter("client.enregistre", { clientId: client.id, nom: client.nom, telephone: null, retire: false });
    await s.depot.ajouter("article.enregistre", { articleId, nom: "Climatiseur", prix: 200_000, retire: false });
    await s.depot.ajouter("stock.mouvement", { articleId, ecart: 5, motif: "entree" });
    await s.synchro();
    await clarisse.synchro();
    const lignes = [
      { articleId, nom: "Climatiseur", prix: 200_000, quantite: 2 },
      { articleId: null, nom: "Pose", prix: 50_000, quantite: 1 },
    ];
    const { total } = totaliserPiece(lignes, 0, 1800);
    const devis = { pieceId: nouvelId(), genre: "devis" as const, client, lignes, tva: 1800, total };
    await clarisse.depot.ajouter("piece.emise", devis);
    let etat = await clarisse.depot.etat(0);
    expect(etat.clients[0]!.du).toBe(0);
    expect(etat.pieces).toMatchObject([{ statut: "attente", numero: expect.stringMatching(/^DV/) }]);

    const facture = { ...devis, pieceId: nouvelId(), genre: "facture" as const, origine: devis.pieceId };
    await clarisse.depot.ajouter("piece.emise", facture);
    await expect(clarisse.depot.ajouter("piece.emise", { ...facture, pieceId: nouvelId() })).rejects.toThrow("déjà facturé");
    await clarisse.depot.ajouter("piece.reglee", { pieceId: facture.pieceId, client, montant: 200_000, moyen: "wave" });
    await clarisse.synchro();
    for (const x of [s, serge]) await x.synchro();
    etat = await s.depot.etat(0);
    expect(etat.refus).toEqual([]);
    expect(etat.clients[0]!.du).toBe(total - 200_000);
    expect(etat.articles[0]!.stock).toBe(3);
    expect(etat.jour.encaisse).toBe(200_000);
    expect(etat.pieces.find((p) => p.id === facture.pieceId)).toMatchObject({ statut: "due", reste: total - 200_000, auteur: "Clarisse" });
    expect((await serge.depot.etat(0)).pieces).toEqual([]);
    await expect(s.depot.ajouter("piece.reglee", { pieceId: facture.pieceId, client, montant: total, moyen: "wave" })).rejects.toThrow(
      "dépasse",
    );
    const annulation = { pieceId: facture.pieceId, client, genre: "facture" as const, total, lignes, raison: "" };
    await expect(s.depot.ajouter("piece.annulee", annulation)).rejects.toThrow("déjà reçu un paiement");
  });

  it("un avoir annule la facture, la dette et la sortie de stock", async () => {
    const s = await societe(app);
    const client = { id: nouvelId(), nom: "M. Ehui" };
    const articleId = nouvelId();
    await s.depot.ajouter("client.enregistre", { clientId: client.id, nom: client.nom, telephone: null, retire: false });
    await s.depot.ajouter("article.enregistre", { articleId, nom: "Pompe", prix: 90_000, retire: false });
    await s.depot.ajouter("stock.mouvement", { articleId, ecart: 4, motif: "entree" });
    const lignes = [{ articleId, nom: "Pompe", prix: 90_000, quantite: 1 }];
    const f = { pieceId: nouvelId(), genre: "facture" as const, client, lignes, tva: 0, total: 90_000 };
    await s.depot.ajouter("piece.emise", f);
    await s.synchro();
    await s.depot.ajouter("piece.annulee", { pieceId: f.pieceId, client, genre: "facture", total: 90_000, lignes, raison: "Erreur" });
    await s.synchro();
    const etat = await s.depot.etat(0);
    expect(etat.refus).toEqual([]);
    expect(etat.clients[0]!.du).toBe(0);
    expect(etat.articles[0]!.stock).toBe(4);
    expect(etat.pieces).toMatchObject([{ statut: "annulee", avoir: expect.stringMatching(/^AV/), reste: 0 }]);
  });
});
