import { mkdirSync } from "node:fs";

import { ouvrirBase } from "./base.ts";
import { semerAnnuaire } from "./exemples/annuaire.ts";
import { semerEntreprise } from "./exemples/entreprise.ts";
import { semerMedical } from "./exemples/medical.ts";
import { semerMobile } from "./exemples/mobile.ts";
import { creerPlateau, MOT_DE_PASSE } from "./exemples/plateau.ts";
import { semerRestaurant } from "./exemples/restaurant.ts";
import { semerTransport } from "./exemples/transport.ts";

/** Remplit une base locale vide avec les exemples. Jamais une vraie base. */
if (process.env.DATABASE_URL || process.env.NODE_ENV === "production") throw new Error("L’exemple ne s’écrit que dans la base locale.");
const dossier = process.env.DOSSIER_EXEMPLE ?? ".donnees/pglite";
mkdirSync(dossier, { recursive: true });
const plateau = creerPlateau({
  base: await ouvrirBase(undefined, dossier),
  adresse: process.env.ADRESSE_PUBLIQUE ?? "http://localhost:5173",
  secret: process.env.AUTH_SECRET ?? "developpement-local-uniquement-0000",
});
await semerEntreprise(plateau);
await semerRestaurant(plateau);
await semerMedical(plateau);
await semerMobile(plateau);
await semerTransport(plateau);
await semerAnnuaire(plateau);
console.log(`Exemples prêts, mot de passe ${MOT_DE_PASSE}
Lagune Services, directrice : directrice@exemple.ci
Chez Awa, patronne : patronne@exemple.ci
Akwaba Médical, gérante : gerante@exemple.ci
Traoré Cash, patron : kiosque@exemple.ci
Comoé Mobilité, directrice : transport@exemple.ci
Employés, par numéro (le code s'affiche dans la console du serveur) : 05 00 00 00 01 à 07, 05 00 00 00 21, 22, 31, 33 et 34, 05 00 00 00 41 à 44`);
process.exit(0);
