import { expect } from "vitest";

import { nouvelId, OFFRE_DE_DEPART, prixLicence, type Achat, type Envoi, type MaLicence, type Reponse, type Securite } from "@fiessou/noyau";

import { creerApplication } from "../src/application.ts";
import { codeTotp, pasTotp } from "../src/securite/coffre.ts";
import { ouvrirBase, type Base } from "../src/base.ts";

export const ADMIN = "admin@exemple.test";
export const adresse = "http://localhost:5173";
/** Derniers codes « envoyés », par adresse ou numéro. */
export const codes = new Map<string, string>();
export const envois: string[] = [];
const noter = (cible: string, texte: string) => {
  envois.push(cible);
  const code = /^\d{6}/.exec(texte);
  if (code) codes.set(cible, code[0]);
};

/** `exemple` : sans appareil à autoriser ni double facteur, pour les tests qui portent sur le métier. */
export async function ouvrirApplication({
  exemple = false,
  stockEntier = false,
  base,
  paiementEssai = true,
}: { exemple?: boolean; stockEntier?: boolean; base?: Base; paiementEssai?: boolean } = {}) {
  return creerApplication({
    base: base ?? (await ouvrirBase(undefined)),
    adresse,
    secret: "secret-de-test-secret-de-test-1234",
    exemple,
    stockEntier,
    paiementEssai,
    administrateurs: [ADMIN],
    messager: { email: async (a, _, t) => noter(a, t), telephone: async (n, t) => noter(n, t) },
  });
}
export type Application = Awaited<ReturnType<typeof ouvrirApplication>>;

export const MOT_DE_PASSE = "tournevis-9-lune";
let numero = 0;
/** Un navigateur : il garde ses cookies d'un appel à l'autre. */
export function navigateur(app: Application) {
  const cookies = new Map<string, string>();
  const appeler = async (chemin: string, corps?: unknown, method = corps === undefined ? "GET" : "POST", origin = adresse) => {
    const r = await app.request(`/api${chemin}`, {
      method,
      headers: { cookie: [...cookies].map((c) => c.join("=")).join("; "), "content-type": "application/json", origin },
      body: corps === undefined ? undefined : corps instanceof Uint8Array ? new Uint8Array(corps) : JSON.stringify(corps),
    });
    for (const c of r.headers.getSetCookie()) {
      const [nom, ...valeur] = c.split(";")[0]!.split("=");
      cookies.set(nom!, valeur.join("="));
    }
    return r;
  };
  return { appeler, cookies };
}
export type Navigateur = ReturnType<typeof navigateur>;

export async function inscrire({ appeler }: Navigateur, nom: string, email: string, motDePasse = MOT_DE_PASSE) {
  expect((await appeler("/auth/inscription/code", { email })).status).toBe(200);
  const r = await appeler("/auth/inscription/verifier", { email, code: codes.get(email) });
  expect(r.status).toBe(200);
  const { jeton } = (await r.json()) as { jeton: string };
  return appeler("/auth/inscription/compte", { jeton, nom, email, motDePasse });
}

export async function inscrit(app: Application, email = `essai${numero + 1}@exemple.test`) {
  const n = ++numero;
  const telephone = `+22507${String(n).padStart(8, "0")}`;
  const nav = navigateur(app);
  const { appeler } = nav;
  expect((await inscrire(nav, "Fatim", email)).status).toBe(200);
  const demanderCode = (phoneNumber = telephone) => appeler("/auth/phone-number/send-otp", { phoneNumber });
  const verifierTelephone = (phoneNumber = telephone, code = codes.get(phoneNumber)) =>
    appeler("/auth/phone-number/verify", { phoneNumber, code, updatePhoneNumber: true });
  return { appeler, cookies: nav.cookies, email, telephone, demanderCode, verifierTelephone };
}

export async function compteVerifie(app: Application, email?: string) {
  const c = await inscrit(app, email);
  expect((await c.demanderCode()).status).toBe(200);
  expect((await c.verifierTelephone()).status).toBe(200);
  const creerActivite = async (nom = "Boutique", id = nouvelId()) => {
    expect((await c.appeler(`/entreprises/${id}`, { nom, metier: "boutique", taille: "solo" }, "PUT")).status).toBe(200);
    return id;
  };
  const synchro = async (id: string, envoi: Envoi) => {
    const r = await c.appeler(`/entreprises/${id}/synchro`, envoi);
    if (!r.ok) throw new Error(await r.text());
    return (await r.json()) as Reponse;
  };
  return { ...c, creerActivite, synchro };
}

export const securite = async (n: Pick<Navigateur, "appeler">) => (await (await n.appeler("/securite")).json()) as Securite;

/** Un compte vert, avec son application de codes et ses codes de secours. */
export async function compteProtege(app: Application, email?: string) {
  const c = await compteVerifie(app, email);
  const { secret } = (await (await c.appeler("/securite/application", {})).json()) as { secret: string };
  let pas = pasTotp() - 1;
  /** Un code neuf à chaque appel : l'application refuse deux fois le même. */
  const codeNeuf = () => codeTotp(secret, pas++);
  expect((await c.appeler("/securite/application/confirmer", { code: codeNeuf() })).status).toBe(200);
  const { lot, codes: secours } = (await (await c.appeler("/securite/secours", {})).json()) as { lot: string; codes: string[] };
  expect((await c.appeler("/securite/secours/confirmer", { lot, code: secours[2] })).status).toBe(200);
  /** Achète et active une licence, comme un client. */
  const abonner = async (id: string, achat: Partial<Extract<Achat, { genre: "licence" }>> = {}) => {
    const complet = { genre: "licence", taille: "solo", mois: 1, plus: 0, ...achat } as const;
    const commande = nouvelId();
    const montant = prixLicence(OFFRE_DE_DEPART, complet.taille, complet.mois, complet.plus);
    const chemin = `/entreprises/${id}/licence/commandes`;
    const r = await c.appeler(chemin, { id: commande, achat: complet, paiement: "wave", montant });
    if (!r.ok) throw new Error(await r.text());
    const l = (await (await c.appeler(`${chemin}/${commande}/payer-essai`, {})).json()) as MaLicence;
    const { code } = l.commandes.find((x) => x.id === commande)!;
    const a = await c.appeler("/licences/activer", { code });
    if (!a.ok) throw new Error(await a.text());
    return code!;
  };
  return { ...c, secret, codeNeuf, secours, abonner };
}
