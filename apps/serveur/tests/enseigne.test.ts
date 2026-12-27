import { expect, it } from "vitest";

import { nouvelId, type Compte, type Enseigne } from "@fiessou/noyau";

import { compteVerifie, navigateur, ouvrirApplication } from "./aide.ts";

const image = "data:image/png;base64,AAAA";

it("donne l'enseigne avant la connexion, sans rien dire du compte", async () => {
  const app = await ouvrirApplication();
  const { appeler } = await compteVerifie(app);
  const id = nouvelId();
  await appeler(`/entreprises/${id}`, { nom: "Chez Awa", metier: "restaurant", taille: "equipe" }, "PUT");
  const regle = await appeler(`/entreprises/${id}`, { slogan: "Le goût du pays", couleur: "#b91c1c", logo: image }, "PATCH");
  const [e] = ((await regle.json()) as Compte).entreprises;
  expect(e!.marque).toMatchObject({ slogan: "Le goût du pays", couleur: "#b91c1c", accent: null });
  // Le compte ne porte que la version : l'image ne voyage pas à chaque synchronisation.
  expect(e!.marque.logo).not.toContain("data:");

  const inconnu = navigateur(app);
  const vue = (await (await inconnu.appeler(`/enseignes/${id}`)).json()) as Enseigne;
  expect(vue).toEqual({ id, nom: "Chez Awa", slogan: "Le goût du pays", couleur: "#b91c1c", accent: null, logo: image });
  expect((await inconnu.appeler(`/enseignes/${nouvelId()}`)).status).toBe(404);
  expect((await inconnu.appeler("/enseignes/awa")).status).toBe(404);

  await appeler(`/entreprises/${id}`, { logo: null }, "PATCH");
  expect(((await (await inconnu.appeler(`/enseignes/${id}`)).json()) as Enseigne).logo).toBeNull();
});

it("ne laisse pas un autre compte changer l'enseigne", async () => {
  const app = await ouvrirApplication();
  const [a, b] = [await compteVerifie(app), await compteVerifie(app)];
  const id = nouvelId();
  await a.appeler(`/entreprises/${id}`, { nom: "A", metier: "boutique", taille: "solo" }, "PUT");
  expect((await b.appeler(`/entreprises/${id}`, { couleur: "#000000" }, "PATCH")).status).toBe(404);
});
