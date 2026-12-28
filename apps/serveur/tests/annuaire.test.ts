import { expect, it } from "vitest";

import { nouvelId, type Compte, type DemandeEnvoyee, type DemandeRecue, type FicheAnnuaire, type Resultat } from "@fiessou/noyau";

import { compteVerifie, envois, inscrit, navigateur, ouvrirApplication, type Application, type Navigateur } from "./aide.ts";

const PAGE = {
  publiee: true,
  rubrique: "sante",
  ville: "Abidjan",
  commune: "Marcory",
  presentation: "Vente de matériel médical",
  services: [{ nom: "Lits médicaux", detail: "Livraison et montage" }],
  telephone: "+2250700000028",
  whatsapp: null,
  email: "contact@kalao.exemple",
  site: "kalao.exemple",
  adresse: "Rue des Jardins",
  repere: "Derrière la pharmacie",
  position: { latitude: 5.3, longitude: -3.98 },
  horaires: null,
};
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T;
const statut = async (r: Promise<Response>) => (await r).status;

async function kalao(app: Application, page: object = PAGE) {
  const patron = await compteVerifie(app);
  const id = await patron.creerActivite("Kalao Médical");
  expect((await patron.appeler(`/entreprises/${id}/annuaire`, page, "PUT")).status).toBe(200);
  return { patron, id };
}
const demander = (n: Pick<Navigateur, "appeler">, id: string, corps: object = {}) =>
  n.appeler(`/annuaire/${id}/devis`, { id: nouvelId(), service: "Lits médicaux", besoin: "Quatre lits pour une clinique", ...corps });

it("montre la carte à tous et garde les coordonnées pour qui a un compte", async () => {
  const app = await ouvrirApplication();
  const { id } = await kalao(app);
  const inconnu = navigateur(app);
  const brut = await (await inconnu.appeler("/annuaire?q=lits&ville=Marcory")).text();
  expect((JSON.parse(brut) as Resultat).cartes.map((c) => c.nom)).toEqual(["Kalao Médical"]);
  const fermee = await (await inconnu.appeler(`/annuaire/${id}`)).text();
  expect(JSON.parse(fermee)).toMatchObject({ acces: "ferme", details: null, carte: { nom: "Kalao Médical", commune: "Marcory" } });
  for (const texte of [brut, fermee]) for (const secret of ["0700000028", "kalao.exemple", "pharmacie", "Jardins", "3.98"]) expect(texte).not.toContain(secret);

  // Un compte dont le numéro n'est pas vérifié ne voit rien de plus.
  const moitie = await inscrit(app);
  expect(await json<FicheAnnuaire>(moitie.appeler(`/annuaire/${id}`))).toMatchObject({ acces: "a-verifier", details: null });
  expect(await statut(demander(moitie, id))).toBe(403);
  expect(await statut(demander(inconnu, id))).toBe(401);

  expect(await json(inconnu.appeler("/annuaire/moi"))).toEqual({ acces: "ferme", nom: null });
  const client = await compteVerifie(app);
  expect(await json(client.appeler("/annuaire/moi"))).toEqual({ acces: "ouvert", nom: "Fatim" });
  const ouverte = await json<FicheAnnuaire>(client.appeler(`/annuaire/${id}`));
  expect(ouverte).toMatchObject({ acces: "ouvert", details: { telephone: "+2250700000028", site: "https://kalao.exemple", repere: "Derrière la pharmacie" } });
});

it("ne montre pas une page retirée, et seul le propriétaire la change", async () => {
  const app = await ouvrirApplication();
  const { patron, id } = await kalao(app, { ...PAGE, publiee: false });
  const client = await compteVerifie(app);
  expect((await json<Resultat>(client.appeler("/annuaire"))).total).toBe(0);
  expect(await statut(client.appeler(`/annuaire/${id}`))).toBe(404);
  expect(await statut(demander(client, id))).toBe(404);
  expect(await statut(client.appeler(`/entreprises/${id}/annuaire`, PAGE, "PUT"))).toBe(404);
  expect(await statut(client.appeler(`/entreprises/${id}/annuaire`))).toBe(404);
  const refus = await patron.appeler(`/entreprises/${id}/annuaire`, { ...PAGE, commune: null }, "PUT");
  expect([refus.status, await json(refus)]).toEqual([400, { message: "Choisissez la commune d’Abidjan" }]);
});

it("mène une demande de devis du client à l'entreprise, puis la réponse au client", async () => {
  const app = await ouvrirApplication();
  const { patron, id } = await kalao(app);
  const client = await compteVerifie(app);
  const demandeId = nouvelId();
  envois.length = 0;
  expect(await statut(demander(client, id, { id: demandeId }))).toBe(200);
  // Un double appui ne compte qu'une fois.
  expect(await json<DemandeEnvoyee[]>(demander(client, id, { id: demandeId }))).toHaveLength(1);
  expect(envois).toEqual([patron.email]);

  const lire = () => json<{ demandes: DemandeRecue[] }>(patron.appeler(`/entreprises/${id}/annuaire`));
  expect((await lire()).demandes).toMatchObject([{ id: demandeId, client: "Fatim", telephone: null, statut: "attente" }]);
  expect((await json<Compte>(patron.appeler("/compte"))).entreprises[0]!.devisEnAttente).toBe(1);

  const repondre = (geste: string, qui: Pick<Navigateur, "appeler"> = patron) =>
    qui.appeler(`/entreprises/${id}/devis/${demandeId}`, { geste, message: "Je vous appelle à midi" });
  expect(await statut(repondre("accepter", client))).toBe(404);
  expect(await statut(repondre("terminer"))).toBe(409);
  expect(await json<DemandeRecue[]>(repondre("accepter"))).toMatchObject([{ statut: "acceptee", telephone: client.telephone }]);
  expect(await statut(repondre("refuser"))).toBe(409);
  expect(envois).toEqual([patron.email, client.email]);
  expect((await json<Compte>(patron.appeler("/compte"))).entreprises[0]!.devisEnAttente).toBeUndefined();

  const vues = await json<DemandeEnvoyee[]>(client.appeler("/annuaire/demandes"));
  expect(vues).toMatchObject([{ statut: "acceptee", reponse: "Je vous appelle à midi", entreprise: { id, nom: "Kalao Médical" } }]);
  expect(await statut(client.appeler(`/annuaire/demandes/${demandeId}/annuler`, {}))).toBe(409);
  expect(await json<DemandeRecue[]>(repondre("terminer"))).toMatchObject([{ statut: "terminee", reponse: "Je vous appelle à midi" }]);
});

it("arrête les abus : trop de demandes, sa propre entreprise, la demande d'un autre", async () => {
  const app = await ouvrirApplication();
  const { patron, id } = await kalao(app);
  const [a, b] = [await compteVerifie(app), await compteVerifie(app)];
  expect(await statut(demander(patron, id))).toBe(400);
  expect(await statut(demander(a, id, { service: "Inventé" }))).toBe(400);
  expect(await statut(demander(a, id, { besoin: "Lit" }))).toBe(400);
  const premiere = nouvelId();
  expect(await statut(demander(a, id, { id: premiere }))).toBe(200);
  expect(await statut(demander(b, id, { id: premiere }))).toBe(400);
  expect(await statut(b.appeler(`/annuaire/demandes/${premiere}/annuler`, {}))).toBe(409);
  for (let i = 0; i < 2; i++) expect(await statut(demander(a, id))).toBe(200);
  expect(await statut(demander(a, id))).toBe(429);
  // Annuler libère la place, et la demande annulée disparaît chez l'entreprise.
  expect(await statut(a.appeler(`/annuaire/demandes/${premiere}/annuler`, {}))).toBe(200);
  expect((await json<{ demandes: DemandeRecue[] }>(patron.appeler(`/entreprises/${id}/annuaire`))).demandes).toHaveLength(2);
  expect(await statut(demander(a, id))).toBe(200);
  // Un autre site ne peut pas envoyer à la place du visiteur : du texte simple partirait sans contrôle du navigateur.
  const pirate = await app.request(`/api/annuaire/${id}/devis`, {
    method: "POST",
    headers: { cookie: [...b.cookies].map((c) => c.join("=")).join("; "), "content-type": "text/plain", origin: "https://pirate.test" },
    body: JSON.stringify({ id: nouvelId(), service: null, besoin: "Depuis un autre site" }),
  });
  expect(pirate.status).toBe(403);
});

it("sert le logo comme une image, à part", async () => {
  const app = await ouvrirApplication();
  const { patron, id } = await kalao(app);
  expect(await statut(patron.appeler(`/annuaire/${id}/logo`))).toBe(404);
  await patron.appeler(`/entreprises/${id}`, { logo: "data:image/png;base64,AAAA" }, "PATCH");
  const r = await navigateur(app).appeler(`/annuaire/${id}/logo`);
  expect([r.status, r.headers.get("content-type"), (await r.arrayBuffer()).byteLength]).toEqual([200, "image/png", 3]);
});
