import { beforeAll, describe, expect, it } from "vitest";

import { Depot, nouvelId, synchroniser, type Compte } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { codes, compteVerifie, envois, inscrit, navigateur, ouvrirApplication, type Application } from "./aide.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication();
}, 60_000);

const activite = { nom: "Boutique", metier: "boutique", taille: "solo" };

describe("inscription", () => {
  it("exige l'e-mail vérifié, puis le numéro vérifié, avant toute activité", async () => {
    const c = await inscrit(app);
    const creer = async () => (await c.appeler(`/entreprises/${nouvelId()}`, activite, "PUT")).status;
    expect(await creer()).toBe(403);
    const avant = envois.length;
    expect((await c.demanderCode()).status).toBe(403);
    expect(envois.length).toBe(avant);
    expect((await c.verifierEmail()).status).toBe(200);
    expect(await creer()).toBe(403);
    expect((await c.demanderCode()).status).toBe(200);
    expect((await c.verifierTelephone()).status).toBe(200);
    expect(await creer()).toBe(200);
    const compte = (await (await c.appeler("/compte")).json()) as Compte;
    expect(compte).toMatchObject({ emailVerifie: true, telephone: c.telephone, telephoneVerifie: true });
  });

  it("n'envoie aucun message à un inconnu", async () => {
    const avant = envois.length;
    expect((await navigateur(app).appeler("/auth/phone-number/send-otp", { phoneNumber: "+2250700000099" })).status).toBe(403);
    expect(envois.length).toBe(avant);
  });

  it("refuse un numéro fixe, un numéro mal écrit et un numéro déjà pris", async () => {
    const autre = await compteVerifie(app);
    const c = await inscrit(app);
    await c.verifierEmail();
    expect((await c.demanderCode("+2252722123456")).status).toBe(400);
    expect((await c.demanderCode("0707123456")).status).toBe(400);
    await c.demanderCode(autre.telephone);
    expect((await c.verifierTelephone(autre.telephone)).status).toBe(400);
  });

  it("bloque un code après trois erreurs", async () => {
    const c = await inscrit(app);
    await c.verifierEmail();
    await c.demanderCode();
    const bon = codes.get(c.telephone)!;
    const faux = bon === "000000" ? "111111" : "000000";
    for (let i = 0; i < 3; i++) expect((await c.verifierTelephone(c.telephone, faux)).ok).toBe(false);
    expect((await c.verifierTelephone(c.telephone, bon)).ok).toBe(false);
  });

  it("demande le mot de passe pour changer un numéro vérifié, et prévient par e-mail", async () => {
    const c = await compteVerifie(app);
    const phoneNumber = "+2250500000001";
    expect((await c.demanderCode(phoneNumber)).status).toBe(403);
    expect((await c.appeler("/auth/phone-number/send-otp", { phoneNumber, motDePasse: "faux-mot" })).status).toBe(403);
    expect((await c.appeler("/auth/phone-number/send-otp", { phoneNumber, motDePasse: "motdepasse" })).status).toBe(200);
    const verifier = { phoneNumber, code: codes.get(phoneNumber), updatePhoneNumber: true };
    expect((await c.appeler("/auth/phone-number/verify", verifier)).status).toBe(403);
    expect((await c.appeler("/auth/phone-number/verify", { ...verifier, motDePasse: "motdepasse" })).status).toBe(200);
    expect(((await (await c.appeler("/compte")).json()) as Compte).telephone).toBe(phoneNumber);
    expect(envois.at(-1)).toBe(c.email);
  });
});

describe("connexion", () => {
  it("change un mot de passe oublié et ferme les anciennes sessions", async () => {
    const c = await compteVerifie(app);
    const n = navigateur(app);
    expect((await n.appeler("/auth/email-otp/request-password-reset", { email: c.email })).status).toBe(200);
    const corps = { email: c.email, otp: codes.get(c.email), password: "nouveau-mot" };
    expect((await n.appeler("/auth/email-otp/reset-password", corps)).status).toBe(200);
    expect((await c.appeler("/compte")).status).toBe(401);
    expect((await n.appeler("/auth/sign-in/email", { email: c.email, password: "motdepasse" })).status).toBe(401);
    expect((await n.appeler("/auth/sign-in/email", { email: c.email, password: "nouveau-mot" })).status).toBe(200);
  });

  it("garde fermées les entrées par code seul", async () => {
    const c = await compteVerifie(app);
    const n = navigateur(app);
    expect((await n.appeler("/auth/sign-in/email-otp", { email: c.email, otp: "000000" })).status).toBe(404);
    expect((await n.appeler("/auth/sign-in/phone-number", { phoneNumber: c.telephone, password: "motdepasse" })).status).toBe(404);
  });

  it("refuse un appel venu d'un autre site", async () => {
    const c = await compteVerifie(app);
    const r = await app.request("/api/entreprises/x/synchro", {
      method: "POST",
      headers: { "content-type": "text/plain", origin: "https://autre.test" },
      body: "{}",
    });
    expect(r.status).toBe(403);
    expect((await c.appeler("/compte")).status).toBe(200);
  });
});

describe("plusieurs activités", () => {
  it("un compte en a plusieurs, chacune avec ses données", async () => {
    const c = await compteVerifie(app);
    const [gaz, telephones] = [await c.creerActivite("Gaz"), await c.creerActivite("Téléphones")];
    const compte = (await (await c.appeler("/compte")).json()) as Compte;
    expect(compte.entreprises.map((e) => e.nom)).toEqual(["Gaz", "Téléphones"]);

    const [a, b] = [await Depot.ouvrir(baseMemoire()), await Depot.ouvrir(baseMemoire())];
    await a.ajouter("depense", { montant: 500, motif: "Transport" });
    await synchroniser(a, (e) => c.synchro(gaz, e));
    await synchroniser(b, (e) => c.synchro(telephones, e));
    expect((await b.etat(0)).jour.depense).toBe(0);
    expect((await b.etat(0)).entreprise?.nom).toBe("Téléphones");
  });

  it("garde les coordonnées sans toucher aux autres réglages", async () => {
    const c = await compteVerifie(app);
    const id = await c.creerActivite();
    const regler = async (r: object) => ((await (await c.appeler(`/entreprises/${id}`, r, "PATCH")).json()) as Compte).entreprises[0];
    await regler({ depassement: "avertir" });
    expect(await regler({ telephone: " 07 07 12 34 56 ", adresse: "" })).toMatchObject({
      depassement: "avertir",
      telephone: "07 07 12 34 56",
      adresse: null,
    });
    expect((await c.appeler(`/entreprises/${id}`, {}, "PATCH")).status).toBe(400);
  });

  it("un double appui ne crée pas deux activités", async () => {
    const c = await compteVerifie(app);
    const id = await c.creerActivite();
    await c.creerActivite("Autre nom", id);
    expect(((await (await c.appeler("/compte")).json()) as Compte).entreprises).toMatchObject([{ id, nom: "Boutique" }]);
  });

  it("cache entièrement l'activité d'un autre compte", async () => {
    const [a, b] = [await compteVerifie(app), await compteVerifie(app)];
    const id = await a.creerActivite();
    const envoi = { appareil: { id: nouvelId(), nom: "A" }, depuis: 0, tour: null, operations: [] };
    expect((await b.appeler(`/entreprises/${id}/synchro`, envoi)).status).toBe(404);
    expect((await b.appeler(`/entreprises/${id}`, { depassement: "avertir" }, "PATCH")).status).toBe(404);
    expect((await b.appeler(`/entreprises/${id}`, activite, "PUT")).status).toBe(404);
  });
});

describe("personnel commun", () => {
  const fiche = (affectations: { entrepriseId: string; poste: string }[], reste: object = {}) => ({
    nom: "Fatou",
    telephone: "+2250102030405",
    affectations,
    payeePar: affectations[0]!.entrepriseId,
    ...reste,
  });

  it("une personne a une seule fiche, plusieurs activités et un seul payeur", async () => {
    const c = await compteVerifie(app);
    const [com, vtc] = [await c.creerActivite("Communication"), await c.creerActivite("VTC")];
    const id = nouvelId();
    const mettre = (f: object, cle = id) => c.appeler(`/personnel/${cle}`, f, "PUT");
    expect((await mettre(fiche([{ entrepriseId: com, poste: "Assistante" }]))).status).toBe(200);
    const r = await mettre(
      fiche([
        { entrepriseId: com, poste: "Assistante" },
        { entrepriseId: vtc, poste: "Chauffeur" },
      ]),
    );
    const compte = (await r.json()) as Compte;
    expect(compte.personnel).toHaveLength(1);
    expect(compte.personnel[0]).toMatchObject({ id, payeePar: com });
    expect(compte.personnel[0]!.affectations).toHaveLength(2);

    // Le payeur doit être une activité où la personne travaille.
    expect((await mettre(fiche([{ entrepriseId: com, poste: "A" }], { payeePar: vtc }))).status).toBe(400);
    // Le même numéro ne crée pas une seconde fiche.
    const double = await mettre(fiche([{ entrepriseId: vtc, poste: "Chauffeur" }]), nouvelId());
    expect(double.status).toBe(400);
    expect(await double.text()).toContain("Fatou a déjà ce numéro");
  });

  it("n'accepte ni l'activité, ni la fiche d'un autre compte", async () => {
    const [a, b] = [await compteVerifie(app), await compteVerifie(app)];
    const [chezA, chezB] = [await a.creerActivite(), await b.creerActivite()];
    const id = nouvelId();
    expect((await a.appeler(`/personnel/${id}`, fiche([{ entrepriseId: chezA, poste: "Vendeuse" }]), "PUT")).status).toBe(200);
    expect((await b.appeler(`/personnel/${nouvelId()}`, fiche([{ entrepriseId: chezA, poste: "Vendeuse" }]), "PUT")).status).toBe(400);
    expect((await b.appeler(`/personnel/${id}`, fiche([{ entrepriseId: chezB, poste: "Vendeuse" }]), "PUT")).status).toBe(400);
    expect(((await (await a.appeler("/compte")).json()) as Compte).personnel).toMatchObject([
      { id, affectations: [{ entrepriseId: chezA }] },
    ]);
    expect(((await (await b.appeler("/compte")).json()) as Compte).personnel).toEqual([]);
  });
});
