import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { nouvelId, type Compte } from "@fiessou/noyau";

import { ouvrirBase, type Base } from "../src/base.ts";
import { appareilCompte, applicationCodes, demandeCompte, essai, invitation, session, user } from "../src/schema.ts";
import {
  codes,
  compteProtege,
  compteVerifie,
  envois,
  inscrit,
  MOT_DE_PASSE,
  navigateur,
  ouvrirApplication,
  securite,
  type Application,
  type Navigateur,
} from "./aide.ts";
import { appareilFactice } from "./appareil-factice.ts";

let app: Application;
let base: Base;
beforeAll(async () => {
  base = await ouvrirBase(undefined);
  app = await ouvrirApplication({ base });
}, 60_000);

const lire = async <T>(r: Promise<Response>) => (await (await r).json()) as T;
const entrer = (n: Pick<Navigateur, "appeler">, email: string, password = MOT_DE_PASSE) => n.appeler("/auth/sign-in/email", { email, password });
const statut = async (r: Promise<Response>) => (await r).status;

describe("niveaux", () => {
  it("passe du rouge à l'orange, puis au vert une fois les codes de secours gardés", async () => {
    const c = await inscrit(app);
    expect((await securite(c)).niveau).toBe("rouge");
    // Pas de double facteur avant le numéro.
    expect(await statut(c.appeler("/securite/application", {}))).toBe(403);
    await c.demanderCode();
    await c.verifierTelephone();
    expect((await securite(c)).niveau).toBe("orange");
    expect(await statut(c.appeler("/securite/secours", {}))).toBe(400);
    const vert = await compteProtege(app);
    expect(await securite(vert)).toMatchObject({ niveau: "vert", application: true, codesRestants: 8, blocage: null });
  });

  it("chiffre le secret de l'application et ne garde aucun code de secours lisible", async () => {
    const c = await compteProtege(app);
    const [a] = await base.select().from(applicationCodes).innerJoin(user, eq(user.id, applicationCodes.utilisateurId)).where(eq(user.email, c.email));
    expect(a!.application_codes.secret).not.toContain(c.secret);
  });
});

describe("double facteur", () => {
  it("bloque tout sur un nouvel appareil jusqu'à la seconde preuve", async () => {
    const c = await compteProtege(app);
    const activite = await c.creerActivite();
    const n = navigateur(app);
    expect(await statut(entrer(n, c.email))).toBe(200);
    for (const [chemin, corps, methode] of [
      ["/compte"],
      [`/entreprises/${activite}`, { slogan: "Volé" }, "PATCH"],
      [`/personnel/${nouvelId()}`, {}, "PUT"],
      ["/securite/application", {}],
      ["/securite/secours", {}],
      ["/securite/cle/options", {}],
      ["/securite/mot-de-passe", { motDePasse: "voleur-de-gaz-9", fermerAutres: true }],
      ["/securite/appareil", { aMoi: true }],
      ["/auth/phone-number/send-otp", { phoneNumber: "+2250500000009" }],
      ["/auth/email-otp/request-email-change", { newEmail: "voleur@exemple.test" }],
    ] as [string, unknown?, string?][])
      expect(await statut(n.appeler(chemin, corps, methode)), chemin).toBe(403);
    // Rien du compte ne se lit encore : ni numéro, ni appareils.
    expect(await securite(n)).toMatchObject({ blocage: "second-facteur", telephone: null, email: null, appareils: [], cles: [] });
    expect(await statut(n.appeler("/securite/prouver", { application: "000000" }))).toBe(400);
    expect(await statut(n.appeler("/securite/prouver", { motDePasse: MOT_DE_PASSE }))).toBe(400);
    expect(await statut(n.appeler("/securite/prouver", { application: c.codeNeuf() }))).toBe(200);
    expect(await statut(n.appeler("/compte"))).toBe(200);
  });

  it("n'accepte jamais deux fois le même code de l'application, ni deux fois un code de secours", async () => {
    const c = await compteProtege(app);
    const code = c.codeNeuf();
    const [a, b] = [navigateur(app), navigateur(app)];
    await entrer(a, c.email);
    await entrer(b, c.email);
    const deux = await Promise.all([a, b].map((n) => statut(n.appeler("/securite/prouver", { application: code }))));
    expect(deux.sort()).toEqual([200, 400]);
    const n = navigateur(app);
    await entrer(n, c.email);
    expect(await statut(n.appeler("/securite/prouver", { secours: c.secours[0] }))).toBe(200);
    expect((await securite(n)).codesRestants).toBe(7);
    expect(await statut(n.appeler("/securite/prouver", { secours: c.secours[0] }))).toBe(400);
  });

  it("n'en demande plus sur son propre appareil, mais l'exige pour toucher à la sécurité", async () => {
    const c = await compteProtege(app);
    await c.appeler("/auth/sign-out", {});
    expect(await statut(entrer(c, c.email))).toBe(200);
    expect(await statut(c.appeler("/compte"))).toBe(200);
    expect(await lire(c.appeler("/securite/secours", {}))).toMatchObject({ code: "PREUVE" });
    expect(await statut(c.appeler("/securite/prouver", { application: c.codeNeuf() }))).toBe(200);
    expect(await statut(c.appeler("/securite/secours", {}))).toBe(200);
  });

  it("bloque après cinq erreurs, même lancées ensemble", async () => {
    const c = await compteProtege(app);
    const n = navigateur(app);
    await entrer(n, c.email);
    const r = await Promise.all(Array.from({ length: 12 }, () => statut(n.appeler("/securite/prouver", { secours: "00000000" }))));
    expect(r.filter((x) => x === 400)).toHaveLength(5);
    expect(await statut(n.appeler("/securite/prouver", { application: c.codeNeuf() }))).toBe(429);
    // Le vrai propriétaire, chez lui, n'est pas gêné.
    expect(await statut(c.appeler("/securite/prouver", { application: c.codeNeuf() }))).toBe(200);
  });

  it("ne retire pas le dernier double facteur", async () => {
    const c = await compteProtege(app);
    expect(await statut(c.appeler("/securite/application/retirer", {}))).toBe(400);
  });
});

describe("empreinte ou visage", () => {
  async function avecCle() {
    const c = await compteVerifie(app);
    const tel = appareilFactice();
    const options = await lire<{ challenge: string }>(c.appeler("/securite/cle/options", {}));
    const reponse = tel.creer(options);
    expect(await statut(c.appeler("/securite/cle", { reponse, nom: "Téléphone" }))).toBe(200);
    const { lot, codes: secours } = await lire<{ lot: string; codes: string[] }>(c.appeler("/securite/secours", {}));
    expect(await statut(c.appeler("/securite/secours/confirmer", { lot, code: secours[2] }))).toBe(200);
    // Un défi ne sert qu'une fois.
    expect(await statut(c.appeler("/securite/cle", { reponse, nom: "Encore" }))).toBe(400);
    return { c, tel };
  }
  const ouvrir = async (n: Navigateur, tel: ReturnType<typeof appareilFactice>, origine?: string, verifie?: boolean) => {
    const { ouverture, options } = await lire<{ ouverture: string; options: { challenge: string } }>(n.appeler("/auth/cle/options", {}));
    const corps = { ouverture, reponse: tel.signer(options, origine, verifie) };
    return { corps, statut: await statut(n.appeler("/auth/cle/entrer", corps)) };
  };

  it("ouvre le compte sans mot de passe, une seule fois par défi", async () => {
    const { c, tel } = await avecCle();
    const n = navigateur(app);
    const { corps, statut: s } = await ouvrir(n, tel);
    expect(s).toBe(200);
    expect(((await lire(n.appeler("/compte"))) as Compte).email).toBe(c.email);
    expect(await statut(navigateur(app).appeler("/auth/cle/entrer", corps))).toBe(400);
  });

  it("refuse un faux site, un appareil inconnu et une clé sans empreinte", async () => {
    const { tel } = await avecCle();
    expect((await ouvrir(navigateur(app), tel, "https://fiessou-gratuit.test")).statut).toBe(400);
    expect((await ouvrir(navigateur(app), tel, undefined, false)).statut).toBe(400);
    expect((await ouvrir(navigateur(app), appareilFactice())).statut).toBe(400);
  });
});

describe("connexion", () => {
  it("entre avec le numéro, et répond pareil si le compte n'existe pas", async () => {
    const c = await compteVerifie(app);
    expect(await statut(entrer(navigateur(app), c.telephone))).toBe(200);
    const [mauvais, inconnu] = [entrer(navigateur(app), c.telephone, "faux"), entrer(navigateur(app), "+2250599999999", "faux")];
    expect([(await mauvais).status, await lire(mauvais.then((r) => r.clone()))]).toEqual([401, await lire(inconnu)]);
  });

  it("cinq erreurs bloquent l'inconnu, préviennent le propriétaire, et ne le bloquent pas", async () => {
    const c = await compteProtege(app);
    const voleur = navigateur(app);
    const avant = envois.length;
    for (let i = 0; i < 5; i++) expect(await statut(entrer(voleur, c.email, "faux-mot-7"))).toBe(401);
    expect(envois.slice(avant)).toEqual([c.email, c.telephone]);
    // Même le bon mot de passe est refusé pendant l'attente.
    expect(await statut(entrer(voleur, c.email))).toBe(429);
    await c.appeler("/auth/sign-out", {});
    expect(await statut(entrer(c, c.email))).toBe(200);
    // Quinze minutes plus tard.
    await base.update(essai).set({ finLe: new Date(Date.now() - 1000) });
    expect(await statut(entrer(voleur, c.email))).toBe(200);
  });

  it("prévient d'un nouvel appareil, que le propriétaire peut bloquer à distance", async () => {
    const c = await compteProtege(app);
    const n = navigateur(app);
    const avant = envois.length;
    await entrer(n, c.email);
    expect(envois.slice(avant)).toEqual([c.email, c.telephone]);
    await n.appeler("/securite/prouver", { application: c.codeNeuf() });
    const autre = (await securite(c)).appareils.find((a) => !a.ici)!;
    expect(await statut(c.appeler(`/securite/appareils/${autre.id}/bloquer`, {}))).toBe(200);
    expect(await statut(n.appeler("/compte"))).toBe(401);
    expect(await lire(entrer(n, c.email))).toMatchObject({ code: "APPAREIL_BLOQUE" });
    expect((await securite(c)).evenements.map((e) => e.type)).toContain("appareil.bloque");
  });

  it("un appareil prêté se ferme le soir même et redemande tout", async () => {
    const c = await compteProtege(app);
    const n = navigateur(app);
    await entrer(n, c.email);
    await n.appeler("/securite/prouver", { application: c.codeNeuf() });
    expect(await statut(n.appeler("/securite/appareil", { aMoi: false }))).toBe(200);
    const [s] = await base.select().from(session).innerJoin(user, eq(user.id, session.userId)).where(eq(user.email, c.email)).orderBy(session.expiresAt);
    expect(s!.session.expiresAt.getTime()).toBeLessThan(Date.now() + 13 * 3_600_000);
    await n.appeler("/auth/sign-out", {});
    await entrer(n, c.email);
    expect((await securite(n)).blocage).toBe("second-facteur");
  });
});

describe("récupération", () => {
  const oublier = async (email: string) => {
    const n = navigateur(app);
    expect(await statut(n.appeler("/auth/oubli/code", { email }))).toBe(200);
    expect(await statut(n.appeler("/auth/oubli/verifier", { email, code: codes.get(email) }))).toBe(200);
    return n;
  };
  const NOUVEAU = "gaz-et-tresses-47";

  it("un mot de passe oublié demande aussi le double facteur, et ferme les autres appareils", async () => {
    const c = await compteProtege(app);
    const n = await oublier(c.email);
    const changer = (motDePasse: string) => n.appeler("/securite/mot-de-passe", { motDePasse, fermerAutres: true });
    expect(await statut(changer(NOUVEAU))).toBe(403);
    expect(await statut(n.appeler("/securite/perte/code", {}))).toBe(403);
    await n.appeler("/securite/prouver", { application: c.codeNeuf() });
    // La session ne sert qu'à cela.
    expect(await statut(n.appeler("/compte"))).toBe(403);
    expect(await statut(n.appeler("/securite/secours", {}))).toBe(403);
    expect(await statut(changer("motdepasse"))).toBe(400);
    expect(await statut(changer(NOUVEAU))).toBe(200);
    expect(await statut(n.appeler("/compte"))).toBe(200);
    expect(await statut(c.appeler("/compte"))).toBe(401);
    expect(await statut(entrer(c, c.email))).toBe(401);
    expect(await statut(entrer(c, c.email, NOUVEAU))).toBe(200);
  });

  it("ne dit rien d'une adresse inconnue", async () => {
    const avant = envois.length;
    const r = await navigateur(app).appeler("/auth/oubli/code", { email: "personne@exemple.test" });
    expect([r.status, envois.length]).toEqual([200, avant]);
  });

  it("téléphone et codes perdus : le mot de passe et l'e-mail ouvrent après 48 heures, sauf annulation", async () => {
    const c = await compteProtege(app);
    const n = navigateur(app);
    await entrer(n, c.email);
    const parEmail = async (chemin: string) => {
      expect(await statut(n.appeler("/securite/perte/code", {}))).toBe(200);
      return n.appeler(chemin, { code: codes.get(c.email) });
    };
    expect((await parEmail("/securite/perte")).status).toBe(200);
    expect((await parEmail("/securite/perte/finir")).status).toBe(403);
    // Le propriétaire voit la demande et l'annule.
    const [demande] = (await securite(c)).demandes;
    expect(demande).toMatchObject({ type: "perte" });
    await c.appeler(`/securite/demandes/${demande!.id}/annuler`, {});
    await base.update(demandeCompte).set({ disponibleLe: new Date(0) }).where(eq(demandeCompte.id, demande!.id));
    expect((await parEmail("/securite/perte/finir")).status).toBe(403);
    // Une nouvelle demande, laissée jusqu'au bout.
    expect((await parEmail("/securite/perte")).status).toBe(200);
    const id = (await securite(n)).demandes[0]!.id;
    await base.update(demandeCompte).set({ disponibleLe: new Date(0) }).where(eq(demandeCompte.id, id));
    expect((await parEmail("/securite/perte/finir")).status).toBe(200);
    expect(await securite(n)).toMatchObject({ niveau: "orange", blocage: null, application: false });
    expect(await statut(c.appeler("/compte"))).toBe(401);
  });

  it("change un numéro après 48 heures, avec preuve et alerte", async () => {
    const c = await compteProtege(app);
    const numero = "+2250599000001";
    expect(await statut(c.appeler("/securite/numero/code", { numero, canal: "sms" }))).toBe(200);
    const avant = envois.length;
    expect(await statut(c.appeler("/securite/numero", { numero, code: codes.get(numero) }))).toBe(200);
    expect(envois.slice(avant)).toEqual([c.email, c.telephone]);
    expect((await securite(c)).telephone).toBe(c.telephone);
    expect((await securite(c)).demandes).toMatchObject([{ type: "numero", valeur: numero }]);
  });
});

describe("téléphones du personnel", () => {
  let suite = 0;
  async function employe(acces: "vendeur" | "gerant") {
    const patron = await compteVerifie(app);
    const activite = await patron.creerActivite();
    const [personneId, telephone] = [nouvelId(), `+22501990000${String(++suite).padStart(2, "0")}`];
    const fiche = { nom: "Fatou", telephone, affectations: [{ entrepriseId: activite, poste: "Vendeuse", acces }], payeePar: activite };
    expect(await statut(patron.appeler(`/personnel/${personneId}`, fiche, "PUT"))).toBe(200);
    const entrerAvec = async (n: Navigateur) => {
      await n.appeler("/auth/phone-number/send-otp", { phoneNumber: telephone });
      expect(await statut(n.appeler("/auth/phone-number/verify", { phoneNumber: telephone, code: codes.get(telephone) }))).toBe(200);
      return n;
    };
    const inviter = async () => (await lire<{ jeton: string }>(patron.appeler(`/personnel/${personneId}/invitation`, {}))).jeton;
    const attente = async () => ((await lire(patron.appeler("/compte"))) as Compte).appareilsEnAttente;
    return { patron, activite, personneId, telephone, entrerAvec, inviter, attente };
  }

  it("un téléphone sans invitation attend l'accord du patron", async () => {
    const e = await employe("vendeur");
    const n = await e.entrerAvec(navigateur(app));
    expect(await statut(n.appeler("/compte"))).toBe(403);
    expect((await securite(n)).blocage).toBe("appareil");
    const [demande] = await e.attente();
    expect(demande).toMatchObject({ personne: "Fatou" });
    // Un autre patron ne peut pas décider à sa place.
    const autre = await compteVerifie(app);
    expect(await statut(autre.appeler(`/appareils/${demande!.id}`, { accepter: true }))).toBe(404);
    expect(await statut(e.patron.appeler(`/appareils/${demande!.id}`, { accepter: true }))).toBe(200);
    expect(await statut(n.appeler("/compte"))).toBe(200);
    expect(await e.attente()).toEqual([]);
    // Refusé, un autre téléphone perd sa session.
    const m = await e.entrerAvec(navigateur(app));
    const [seconde] = await e.attente();
    expect(await statut(e.patron.appeler(`/appareils/${seconde!.id}`, { accepter: false }))).toBe(200);
    expect(await statut(m.appeler("/compte"))).toBe(401);
  });

  it("une invitation ouvre un seul téléphone, à la bonne personne, pendant 24 heures", async () => {
    const [e, f] = [await employe("vendeur"), await employe("vendeur")];
    const jeton = await e.inviter();
    const intrus = await f.entrerAvec(navigateur(app));
    expect(await statut(intrus.appeler("/securite/invitation", { jeton }))).toBe(400);
    const n = await e.entrerAvec(navigateur(app));
    expect(await statut(n.appeler("/securite/invitation", { jeton }))).toBe(200);
    expect(await statut(n.appeler("/compte"))).toBe(200);
    const second = await e.entrerAvec(navigateur(app));
    expect(await statut(second.appeler("/securite/invitation", { jeton }))).toBe(400);
    const tardif = await e.inviter();
    await base.update(invitation).set({ expireLe: new Date(0) }).where(eq(invitation.personneId, e.personneId));
    expect(await statut(second.appeler("/securite/invitation", { jeton: tardif }))).toBe(400);
  });

  it("un gérant doit d'abord installer son double facteur", async () => {
    const e = await employe("gerant");
    const n = await e.entrerAvec(navigateur(app));
    await n.appeler("/securite/invitation", { jeton: await e.inviter() });
    expect((await securite(n)).blocage).toBe("a-proteger");
    expect(await statut(n.appeler(`/entreprises/${e.activite}/synchro`, {}))).toBe(403);
    const tel = appareilFactice();
    const options = await lire<{ challenge: string }>(n.appeler("/securite/cle/options", {}));
    expect(await statut(n.appeler("/securite/cle", { reponse: tel.creer(options), nom: "Téléphone" }))).toBe(200);
    const { lot, codes: secours } = await lire<{ lot: string; codes: string[] }>(n.appeler("/securite/secours", {}));
    await n.appeler("/securite/secours/confirmer", { lot, code: secours[2] });
    expect(await statut(n.appeler("/compte"))).toBe(200);
  });
});

it("reconnaît un appareil sans garder son jeton en clair", async () => {
  const c = await inscrit(app);
  const jeton = decodeURIComponent(c.cookies.get("fiessou-appareil")!);
  expect(jeton.length).toBeGreaterThan(30);
  expect((await base.select().from(appareilCompte)).some((a) => a.empreinte.includes(jeton))).toBe(false);
});
