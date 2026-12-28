import { eq } from "drizzle-orm";
import { beforeAll, expect, test, vi } from "vitest";

import { composerCode, nouvelId, OFFRE_DE_DEPART, type Administration, type Compte, type Envoi, type MaLicence } from "@fiessou/noyau";

import { ouvrirBase, type Base } from "../src/base.ts";
import { creerLicences } from "../src/licences.ts";
import { licence } from "../src/schema.ts";
import { ADMIN, compteProtege, compteVerifie, envois, navigateur, ouvrirApplication, type Application } from "./aide.ts";

const JOUR = 86_400_000;
let base: Base;
let app: Application;
beforeAll(async () => {
  base = await ouvrirBase(undefined);
  app = await ouvrirApplication({ base });
}, 30_000);

type Client = Awaited<ReturnType<typeof compteProtege>>;
const lire = async (c: Client, id: string) => (await (await c.appeler(`/entreprises/${id}/licence`)).json()) as MaLicence;
const commander = (c: Client, id: string, achat: object, montant: number, paiement = "wave", commande = nouvelId()) =>
  c.appeler(`/entreprises/${id}/licence/commandes`, { id: commande, achat, paiement, montant });
const message = async (r: Response) => ((await r.json()) as { message: string }).message;
const depense = (faiteLe = Date.now()) =>
  ({
  appareil: { id: nouvelId(), nom: "Téléphone" },
  depuis: 0,
  tour: null,
  operations: [{ id: nouvelId(faiteLe), type: "depense", faiteLe, corps: { montant: 500, motif: "Transport", moyen: "especes" } }],
  }) as Envoi;
/** Recule la licence, comme si le temps avait passé. */
const vieillir = async (id: string, jours: number) => {
  for (const p of await base.select().from(licence).where(eq(licence.entrepriseId, id)))
    await base
      .update(licence)
      .set({ debut: new Date(p.debut.getTime() - jours * JOUR), fin: new Date(p.fin.getTime() - jours * JOUR) })
      .where(eq(licence.id, p.id));
};

test("sans licence, on regarde mais on n'enregistre pas ; sans compte vert, on n'achète pas", async () => {
  const c = await compteVerifie(app);
  const id = await c.creerActivite();
  const r = await c.synchro(id, depense());
  expect(r.refusees[0]?.raison).toContain("pas encore de licence");
  expect(r.entreprise.licence).toEqual({ jusqua: null, fin: null });
  const refuse = await commander(c as Client, id, { genre: "licence", taille: "solo", mois: 1 }, 15_000);
  expect(refuse.status).toBe(403);
  expect(await message(refuse)).toContain("sécuriser votre compte");
});

test("acheter, recevoir un code par e-mail, l'activer une seule fois", async () => {
  const c = await compteProtege(app);
  const id = await c.creerActivite();
  const achat = { genre: "licence", taille: "equipe", mois: 12 };
  expect(await message(await commander(c, id, achat, 1))).toContain("350\u00a0000");
  const commande = nouvelId();
  expect((await commander(c, id, achat, 350_000, "wave", commande)).status).toBe(200);
  // Un double appui rend la même commande ; une autre attend son tour.
  expect((await commander(c, id, achat, 350_000, "wave", commande)).status).toBe(200);
  expect((await commander(c, id, achat, 350_000)).status).toBe(409);
  expect((await lire(c, id)).commandes[0]).toMatchObject({ statut: "attente", code: null });

  const avant = envois.filter((e) => e === c.email).length;
  const payer = () => c.appeler(`/entreprises/${id}/licence/commandes/${commande}/payer-essai`, {});
  const payes = await Promise.all([payer(), payer()]);
  expect(payes.map((p) => p.status)).toEqual([200, 200]);
  const { code } = (await lire(c, id)).commandes[0]!;
  expect(code).toMatch(/^FIESBTE12/);
  expect(envois.filter((e) => e === c.email).length).toBe(avant + 1);
  // Payer n'ouvre rien : la durée commence à l'activation.
  expect((await lire(c, id)).periodes).toEqual([]);

  const autre = await compteProtege(app);
  expect(await message(await autre.appeler("/licences/activer", { code }))).toContain("n’appartient pas à votre compte");
  const essais = await Promise.all([c.appeler("/licences/activer", { code }), c.appeler("/licences/activer", { code })]);
  expect(essais.map((e) => e.status).sort()).toEqual([200, 400]);
  const compte = (await (await c.appeler("/compte")).json()) as Compte;
  expect(compte.entreprises[0]).toMatchObject({ taille: "equipe" });
  expect((await c.synchro(id, depense())).refusees).toEqual([]);
  // La formule ne se change plus à la main.
  expect((await c.appeler(`/entreprises/${id}`, { taille: "entreprise" }, "PATCH")).status).toBe(400);
});

test("cinq mauvais codes ferment l'activation un quart d'heure", async () => {
  const c = await compteProtege(app);
  const faux = composerCode("boutique", "equipe", 12, "7KQ4M9TX2");
  for (let i = 0; i < 5; i++) expect((await c.appeler("/licences/activer", { code: faux })).status).toBe(400);
  expect((await c.appeler("/licences/activer", { code: faux })).status).toBe(429);
});

test("sept jours de délai, puis lecture ; les ventes d'avant la fin arrivent encore", async () => {
  const c = await compteProtege(app);
  const id = await c.creerActivite();
  await c.abonner(id);
  await vieillir(id, 35);
  expect((await c.synchro(id, depense())).refusees).toEqual([]);
  await vieillir(id, 10);
  const r = await c.synchro(id, depense());
  expect(r.refusees[0]?.raison).toContain("terminée");
  expect(r.entreprise.licence!.jusqua!).toBeLessThan(Date.now());
  expect((await c.synchro(id, depense(Date.now() - 20 * JOUR))).refusees).toEqual([]);
  expect((await c.appeler(`/entreprises/${id}/fichiers/${nouvelId()}?nom=a.pdf`, new TextEncoder().encode("%PDF-1.4"), "PUT")).status).toBe(403);
  // Prolonger rouvre tout.
  await c.abonner(id);
  expect((await c.synchro(id, depense())).refusees).toEqual([]);
});

test("trois utilisateurs en Solo, cinq au plus ; les suivants s'achètent", async () => {
  const c = await compteProtege(app);
  const id = await c.creerActivite();
  await c.abonner(id);
  const employer = (n: number, acces: string | null = "vendeur", personne = nouvelId()) =>
    c.appeler(
      `/personnel/${personne}`,
      {
        nom: `Employé ${n}`,
        telephone: `+22505${c.telephone.slice(-5)}00${n}`,
        affectations: [{ entrepriseId: id, poste: "Vendeur", acces }],
        payeePar: id,
      },
      "PUT",
    );
  const premier = nouvelId();
  expect((await employer(1, "vendeur", premier)).status).toBe(200);
  expect((await employer(2)).status).toBe(200);
  const plein = await employer(3);
  expect(plein.status).toBe(400);
  expect(await message(plein)).toContain("3 utilisateurs");
  // Une fiche sans accès ne compte pas, et modifier une personne déjà comptée reste possible.
  expect((await employer(4, null)).status).toBe(200);
  expect((await employer(1, "gerant", premier)).status).toBe(200);

  const achat = { genre: "acces", nombre: 2 };
  const commande = nouvelId();
  expect((await commander(c, id, achat, 5_000, "wave", commande)).status).toBe(200);
  await c.appeler(`/entreprises/${id}/licence/commandes/${commande}/payer-essai`, {});
  // Appliqué tout de suite, sans code.
  expect((await lire(c, id)).periodes[0]).toMatchObject({ inclus: 3, plus: 2 });
  expect((await employer(3)).status).toBe(200);
  expect(await message(await commander(c, id, { genre: "acces", nombre: 1 }, 2_500))).toContain("5 utilisateurs");
  // Quatre personnes n'entrent pas dans une prolongation prévue pour trois.
  expect(await message(await commander(c, id, { genre: "licence", taille: "solo", mois: 1 }, 15_000))).toContain("retirez d’abord");
});

test("changer de formule garde la date de fin", async () => {
  const c = await compteProtege(app);
  const id = await c.creerActivite();
  await c.abonner(id, { mois: 12 });
  const { fin } = (await lire(c, id)).periodes[0]!;
  const commande = nouvelId();
  expect((await commander(c, id, { genre: "formule", taille: "equipe" }, 200_000, "wave", commande)).status).toBe(200);
  await c.appeler(`/entreprises/${id}/licence/commandes/${commande}/payer-essai`, {});
  expect((await lire(c, id)).periodes[0]).toMatchObject({ taille: "equipe", inclus: 10, fin });
  expect((await commander(c, id, { genre: "formule", taille: "solo" }, 0)).status).toBe(400);
});

test("espèces : l'administrateur seul valide, avec son double facteur, et change les prix", async () => {
  const c = await compteProtege(app);
  const id = await c.creerActivite();
  const commande = nouvelId();
  await commander(c, id, { genre: "licence", taille: "solo", mois: 1 }, 15_000, "especes", commande);
  expect((await c.appeler(`/entreprises/${id}/licence/commandes/${commande}/payer-essai`, {})).status).toBe(403);
  const valider = `/administration/commandes/${commande}/valider`;
  expect((await c.appeler(valider, {})).status).toBe(404);
  expect((await c.appeler("/administration/licences")).status).toBe(404);

  const admin = await compteProtege(app, ADMIN);
  expect(((await (await admin.appeler("/compte")).json()) as Compte).admin).toBe(true);
  const vu = (await (await admin.appeler("/administration/licences")).json()) as Administration;
  expect(vu.commandes[0]).toMatchObject({ id: commande, client: "Fatim", statut: "attente" });
  expect((await admin.appeler(valider, {})).status).toBe(200);
  expect((await admin.appeler(valider, {})).status).toBe(200);
  const { code } = (await lire(c, id)).commandes[0]!;
  expect((await c.appeler("/licences/activer", { code })).status).toBe(200);

  const offre = structuredClone(OFFRE_DE_DEPART);
  offre.formules.solo.parMois = 12_000;
  expect((await admin.appeler("/administration/offre", { ...offre, acces: [] }, "PUT")).status).toBe(400);
  vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ["Date"] });
  expect(await (await admin.appeler("/administration/offre", offre, "PUT")).json()).toMatchObject({ code: "PREUVE" });
  vi.useRealTimers();
  expect((await admin.appeler("/administration/offre", offre, "PUT")).status).toBe(200);
  // La page publique montre aussitôt le nouveau prix.
  expect(await (await admin.appeler("/offre")).json()).toMatchObject({ formules: { solo: { parMois: 12_000 } } });
  expect((await commander(c, id, { genre: "licence", taille: "solo", mois: 1 }, 12_000)).status).toBe(200);
  await admin.appeler("/administration/offre", OFFRE_DE_DEPART, "PUT");
});

test("sans paiement d'essai, le mobile money attend son prestataire", async () => {
  const reel = await ouvrirApplication({ paiementEssai: false });
  const c = await compteProtege(reel);
  const id = await c.creerActivite();
  expect((await commander(c, id, { genre: "licence", taille: "solo", mois: 1 }, 15_000)).status).toBe(400);
  expect((await commander(c, id, { genre: "licence", taille: "solo", mois: 1 }, 15_000, "virement")).status).toBe(200);
});

test("un vendeur ne voit que la date limite ; un rappel ne part qu'une fois", async () => {
  const c = await compteProtege(app);
  const id = await c.creerActivite();
  await c.abonner(id, { mois: 6 });
  const textes: string[] = [];
  const licences = creerLicences({
    base,
    exemple: false,
    essai: false,
    messager: { email: async (a, _o, t) => void (a === c.email && textes.push(t)), telephone: async () => undefined },
  });
  expect(licences.pour("vendeur", await licences.periodesDe(base, id))).not.toHaveProperty("fin");
  await licences.rappeler();
  expect(textes).toEqual([]);
  await vieillir(id, 175);
  await licences.rappeler();
  await licences.rappeler();
  expect(textes).toHaveLength(1);
  expect(textes[0]).toContain("Boutique finit le");
  expect((await navigateur(app).appeler(`/entreprises/${id}/licence`)).status).toBe(401);
});
