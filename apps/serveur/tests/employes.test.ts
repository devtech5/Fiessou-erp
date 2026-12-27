import { beforeAll, describe, expect, it } from "vitest";

import { Depot, nouvelId, synchroniser, type Acces, type Compte, type Corps, type Envoi, type Reponse } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { codes, compteProtege, compteVerifie, envois, MOT_DE_PASSE, navigateur, ouvrirApplication, type Application } from "./aide.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication();
}, 60_000);

let suite = 0;
async function patronEtEmploye(acces: Acces | null) {
  const patron = await compteProtege(app);
  const activite = await patron.creerActivite("Sécurité Plus");
  await patron.abonner(activite);
  const personneId = nouvelId();
  const telephone = `+22501${String(++suite).padStart(8, "0")}`;
  const donner = (niveau: Acces | null) =>
    patron.appeler(
      `/personnel/${personneId}`,
      {
        nom: "Fatou",
        telephone,
        affectations: [{ entrepriseId: activite, poste: "Vendeuse", acces: niveau }],
        payeePar: activite,
        salaire: 90_000,
      },
      "PUT",
    );
  expect((await donner(acces)).status).toBe(200);
  const n = navigateur(app);
  const demander = () => n.appeler("/auth/phone-number/send-otp", { phoneNumber: telephone });
  /** Le patron a envoyé une invitation : le téléphone est accepté d'avance. */
  const entrer = async () => {
    const { jeton } = (await (await patron.appeler(`/personnel/${personneId}/invitation`, {})).json()) as { jeton: string };
    const r = await n.appeler("/auth/phone-number/verify", { phoneNumber: telephone, code: codes.get(telephone) });
    expect((await n.appeler("/securite/invitation", { jeton })).status).toBe(200);
    return r;
  };
  const compte = async () => (await (await n.appeler("/compte")).json()) as Compte;
  const synchro = async (envoi: Envoi) => {
    const r = await n.appeler(`/entreprises/${activite}/synchro`, envoi);
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as Reponse;
  };
  return { patron, activite, telephone, donner, demander, entrer, compte, synchro, appeler: n.appeler };
}

const vente: Corps<"vente"> = {
  lignes: [{ articleId: null, nom: "Gants", prix: 1000, quantite: 1 }],
  total: 1000,
  paiement: { genre: "comptant", moyen: "especes" },
} as const;

describe("employés", () => {
  it("entre avec son seul numéro et ne voit que son activité", async () => {
    const e = await patronEtEmploye("vendeur");
    expect((await e.demander()).status).toBe(200);
    expect((await e.entrer()).status).toBe(200);
    expect(await e.compte()).toMatchObject({
      nom: "Fatou",
      email: null,
      telephoneVerifie: true,
      entreprises: [{ id: e.activite, role: "vendeur" }],
      personnel: [],
    });
    // Ni réglages, ni personnel, ni activité à son nom sans e-mail.
    expect((await e.appeler(`/entreprises/${e.activite}`, { depassement: "avertir" }, "PATCH")).status).toBe(403);
    expect((await e.appeler(`/entreprises/${nouvelId()}`, { nom: "A", metier: "boutique", taille: "solo" }, "PUT")).status).toBe(403);
    expect((await e.appeler(`/personnel/${nouvelId()}`, {}, "PUT")).status).toBe(403);
  });

  it("n'envoie aucun code à une personne sans accès", async () => {
    const e = await patronEtEmploye(null);
    const avant = envois.length;
    expect((await e.demander()).status).toBe(403);
    expect(envois.length).toBe(avant);
  });

  it("n'ouvre jamais un compte à mot de passe avec un simple code", async () => {
    const [autre, orange] = [await compteProtege(app), await compteVerifie(app)];
    const patron = await compteVerifie(app);
    const activite = await patron.creerActivite();
    const fiche = {
      nom: "X",
      telephone: autre.telephone,
      affectations: [{ entrepriseId: activite, poste: "Gérant", acces: "gerant" }],
      payeePar: activite,
    };
    expect((await patron.appeler(`/personnel/${nouvelId()}`, fiche, "PUT")).status).toBe(200);
    const n = navigateur(app);
    expect((await n.appeler("/auth/phone-number/send-otp", { phoneNumber: autre.telephone })).status).toBe(409);
    // Cette personne entre avec son e-mail, et trouve l'activité dans son compte.
    expect(((await (await autre.appeler("/compte")).json()) as Compte).entreprises).toMatchObject([{ id: activite, role: "gerant" }]);
    // Sans double facteur, un accès de gérant reste fermé, mais ses propres activités s'ouvrent toujours.
    const sienne = await orange.creerActivite();
    expect((await patron.appeler(`/personnel/${nouvelId()}`, { ...fiche, telephone: orange.telephone }, "PUT")).status).toBe(200);
    expect(((await (await orange.appeler("/compte")).json()) as Compte).entreprises.map((x) => x.id)).toEqual([sienne]);
    expect((await orange.appeler(`/entreprises/${activite}/synchro`, { appareil: { id: nouvelId(), nom: "A" }, depuis: 0, tour: null, operations: [] })).status).toBe(404);
  });

  it("le serveur refuse ce que le rôle interdit, et cache les dépenses au vendeur", async () => {
    const e = await patronEtEmploye("vendeur");
    await e.demander();
    await e.entrer();
    const [chezPatron, chezFatou] = [await Depot.ouvrir(baseMemoire()), await Depot.ouvrir(baseMemoire())];
    await chezPatron.ajouter("depense", { montant: 90_000, motif: "Salaire" });
    await synchroniser(chezPatron, (x) => e.patron.synchro(e.activite, x));
    // Un appareil modifié pourrait tenter une dépense : le dépôt neuf ignore encore son rôle.
    await chezFatou.ajouter("depense", { montant: 500, motif: "Transport" });
    await chezFatou.ajouter("vente", vente);
    await synchroniser(chezFatou, e.synchro);
    const vu = await chezFatou.etat(0);
    expect(vu.refus).toHaveLength(1);
    expect(vu.jour).toMatchObject({ encaisse: 1000, depense: 0 });
    await synchroniser(chezPatron, (x) => e.patron.synchro(e.activite, x));
    expect((await chezPatron.journal({})).map((x) => [x.genre, x.auteur])).toEqual([
      ["vente", "Fatou"],
      ["depense", null],
    ]);
  });

  it("un accès retiré ferme la porte tout de suite et rend le stock réservé", async () => {
    const e = await patronEtEmploye("vendeur");
    await e.demander();
    await e.entrer();
    const [chezPatron, chezFatou] = [await Depot.ouvrir(baseMemoire()), await Depot.ouvrir(baseMemoire())];
    const versPatron = (x: Envoi) => e.patron.synchro(e.activite, x);
    const articleId = nouvelId();
    await chezPatron.ajouter("article.enregistre", { articleId, nom: "Gilet", prix: 3000, retire: false });
    await chezPatron.ajouter("stock.mouvement", { articleId, ecart: 6, motif: "entree" });
    for (let i = 0; i < 3; i++) {
      await synchroniser(chezPatron, versPatron);
      await synchroniser(chezFatou, e.synchro);
    }
    expect((await chezPatron.etat(0)).articles[0]!.disponible).toBe(3);
    expect((await e.donner(null)).status).toBe(200);
    await expect(synchroniser(chezFatou, e.synchro)).rejects.toThrow("404");
    expect((await e.compte()).entreprises).toEqual([]);
    await synchroniser(chezPatron, versPatron);
    expect((await chezPatron.etat(0)).articles[0]!.disponible).toBe(6);
  });

  it("peut ensuite ajouter un e-mail pour ouvrir sa propre activité", async () => {
    const e = await patronEtEmploye("vendeur");
    await e.demander();
    await e.entrer();
    const newEmail = `fatou${suite}@exemple.test`;
    expect((await e.appeler("/auth/email-otp/request-email-change", { newEmail })).status).toBe(200);
    expect((await e.appeler("/auth/email-otp/change-email", { newEmail, otp: codes.get(newEmail) })).status).toBe(200);
    expect((await e.appeler("/compte/mot-de-passe", { motDePasse: MOT_DE_PASSE })).status).toBe(200);
    expect((await e.appeler(`/entreprises/${nouvelId()}`, { nom: "À moi", metier: "boutique", taille: "solo" }, "PUT")).status).toBe(200);
    expect((await e.compte()).entreprises.map((x) => x.role).sort()).toEqual(["proprietaire", "vendeur"]);
    // Dès lors, le code seul ne suffit plus, et l'e-mail ne change plus avec la seule session.
    expect((await navigateur(app).appeler("/auth/phone-number/send-otp", { phoneNumber: e.telephone })).status).toBe(409);
    expect((await e.appeler("/auth/email-otp/request-email-change", { newEmail: "autre@exemple.test" })).status).toBe(409);
  });

  it("refuse une fausse adresse réservée aux employés", async () => {
    const r = await navigateur(app).appeler("/auth/inscription/code", { email: "2250100000001@sans-email.invalid" });
    expect(r.status).toBe(400);
  });
});
