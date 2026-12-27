import { expect } from "vitest";

import { nouvelId, type Envoi, type Reponse } from "@fiessou/noyau";

import { creerApplication } from "../src/application.ts";
import { ouvrirBase } from "../src/base.ts";

export const adresse = "http://localhost:5173";
/** Derniers codes « envoyés », par adresse ou numéro. */
export const codes = new Map<string, string>();
export const envois: string[] = [];
const noter = (cible: string, texte: string) => {
  envois.push(cible);
  const code = /^\d{6}/.exec(texte);
  if (code) codes.set(cible, code[0]);
};

export async function ouvrirApplication() {
  return creerApplication({
    base: await ouvrirBase(undefined),
    adresse,
    secret: "secret-de-test-secret-de-test-1234",
    messager: { email: async (a, _, t) => noter(a, t), telephone: async (n, t) => noter(n, t) },
  });
}
export type Application = Awaited<ReturnType<typeof ouvrirApplication>>;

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
  return { appeler };
}

export async function inscrit(app: Application) {
  const n = ++numero;
  const email = `essai${n}@exemple.test`;
  const telephone = `+22507${String(n).padStart(8, "0")}`;
  const { appeler } = navigateur(app);
  expect((await appeler("/auth/sign-up/email", { name: "Essai", email, password: "motdepasse" })).status).toBe(200);
  const verifierEmail = () => appeler("/auth/email-otp/verify-email", { email, otp: codes.get(email) });
  const demanderCode = (phoneNumber = telephone) => appeler("/auth/phone-number/send-otp", { phoneNumber });
  const verifierTelephone = (phoneNumber = telephone, code = codes.get(phoneNumber)) =>
    appeler("/auth/phone-number/verify", { phoneNumber, code, updatePhoneNumber: true });
  return { appeler, email, telephone, verifierEmail, demanderCode, verifierTelephone };
}

export async function compteVerifie(app: Application) {
  const c = await inscrit(app);
  expect((await c.verifierEmail()).status).toBe(200);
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
