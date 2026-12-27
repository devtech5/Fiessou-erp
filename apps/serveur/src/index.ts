import { mkdirSync } from "node:fs";

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";

import { creerApplication } from "./application.ts";
import { ouvrirBase } from "./base.ts";
import { messagerConsole } from "./messager.ts";

const { DATABASE_URL, AUTH_SECRET, ADRESSE_PUBLIQUE, DOSSIER_CLIENT, NODE_ENV } = process.env;
const production = NODE_ENV === "production";
if (production && (!DATABASE_URL || !ADRESSE_PUBLIQUE || (AUTH_SECRET?.length ?? 0) < 32)) {
  throw new Error("DATABASE_URL, ADRESSE_PUBLIQUE et AUTH_SECRET (32 caractères au moins) sont obligatoires en production.");
}

if (production) {
  // Garde-fou : sans fournisseur branché, les codes s'afficheraient dans les journaux du serveur.
  throw new Error("Aucun fournisseur d'e-mail et de SMS n'est encore branché : l'inscription ne peut pas ouvrir au public.");
}

const port = Number(process.env.PORT ?? 3100);
if (!DATABASE_URL) mkdirSync(".donnees", { recursive: true });
const app = creerApplication({
  base: await ouvrirBase(DATABASE_URL, ".donnees/pglite"),
  adresse: ADRESSE_PUBLIQUE ?? "http://localhost:5173",
  messager: messagerConsole,
  secret: AUTH_SECRET ?? "developpement-local-uniquement-0000",
});

if (DOSSIER_CLIENT) {
  app.use(serveStatic({ root: DOSSIER_CLIENT }));
  app.get("*", serveStatic({ root: DOSSIER_CLIENT, path: "index.html" }));
}

serve({ fetch: app.fetch, port }, () => console.log(`Fiessou écoute sur le port ${port}`));
