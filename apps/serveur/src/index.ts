import { mkdirSync } from "node:fs";

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";

import { creerApplication } from "./application.ts";
import { ouvrirBase } from "./base.ts";
import { creerDemo } from "./demo.ts";
import { messagerConsole } from "./messager.ts";

const { DATABASE_URL, AUTH_SECRET, ADRESSE_PUBLIQUE, DOSSIER_CLIENT, NODE_ENV, DEMO_CODE, ADMINISTRATEURS } = process.env;

async function ouvrir() {
  if (DEMO_CODE !== undefined) {
    if (DATABASE_URL) throw new Error("La démonstration n’a pas de base : retirez DATABASE_URL.");
    return creerDemo({ adresse: ADRESSE_PUBLIQUE ?? "http://localhost:3100", code: DEMO_CODE });
  }
  const production = NODE_ENV === "production";
  if (production && (!DATABASE_URL || !ADRESSE_PUBLIQUE || (AUTH_SECRET?.length ?? 0) < 32))
    throw new Error("DATABASE_URL, ADRESSE_PUBLIQUE et AUTH_SECRET (32 caractères au moins) sont obligatoires en production.");
  // Garde-fou : sans fournisseur branché, les codes s'afficheraient dans les journaux du serveur.
  if (production)
    throw new Error("Aucun fournisseur d'e-mail et de SMS n'est encore branché : l'inscription ne peut pas ouvrir au public.");
  if (!DATABASE_URL) mkdirSync(".donnees", { recursive: true });
  return creerApplication({
    base: await ouvrirBase(DATABASE_URL, ".donnees/pglite"),
    adresse: ADRESSE_PUBLIQUE ?? "http://localhost:5173",
    messager: messagerConsole,
    administrateurs: (ADMINISTRATEURS ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean),
    paiementEssai: true,
    secret: AUTH_SECRET ?? "developpement-local-uniquement-0000",
  });
}

const port = Number(process.env.PORT ?? 3100);
const app = await ouvrir();

if (DOSSIER_CLIENT) {
  app.use(serveStatic({ root: DOSSIER_CLIENT }));
  app.get("*", serveStatic({ root: DOSSIER_CLIENT, path: "index.html" }));
}

serve({ fetch: app.fetch, port }, () => console.log(`Fiessou écoute sur le port ${port}`));
