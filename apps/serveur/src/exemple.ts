import { mkdirSync } from "node:fs";

import { MOTIF_AVANCE, nouvelId, type Acces, type Corps, type TypeOperation } from "@fiessou/noyau";

import { creerApplication } from "./application.ts";
import { ouvrirBase } from "./base.ts";

/**
 * Remplit une base vide avec une entreprise inventée, pour montrer le module
 * Entreprise. Tout passe par les vraies adresses de l'application : l'exemple
 * obéit aux mêmes règles que la vie réelle. Jamais sur une vraie base.
 */
if (process.env.DATABASE_URL || process.env.NODE_ENV === "production") throw new Error("L’exemple ne s’écrit que dans la base locale.");
const dossier = process.env.DOSSIER_EXEMPLE ?? ".donnees/pglite";
mkdirSync(dossier, { recursive: true });

const adresse = process.env.ADRESSE_PUBLIQUE ?? "http://localhost:5173";
const codes = new Map<string, string>();
const retenir = async (cible: string, texte: string) => void codes.set(cible, texte.slice(0, 6));
const app = creerApplication({
  base: await ouvrirBase(undefined, dossier),
  adresse,
  secret: process.env.AUTH_SECRET ?? "developpement-local-uniquement-0000",
  messager: { email: (a, _, t) => retenir(a, t), telephone: retenir },
});

function visiteur() {
  const cookies = new Map<string, string>();
  return async (chemin: string, corps: unknown, method = "POST") => {
    const r = await app.request(`/api${chemin}`, {
      method,
      headers: { cookie: [...cookies].map((c) => c.join("=")).join("; "), "content-type": "application/json", origin: adresse },
      body: JSON.stringify(corps),
    });
    for (const c of r.headers.getSetCookie()) {
      const [nom, ...valeur] = c.split(";")[0]!.split("=");
      cookies.set(nom!, valeur.join("="));
    }
    if (!r.ok) throw new Error(`${chemin} : ${r.status} ${await r.text()}`);
    return r.json();
  };
}

const JOUR = 86_400_000;
const entreprise = nouvelId();
type Appel = ReturnType<typeof visiteur>;
const appareils = new Map<Appel, string>();
/** Note une opération comme si elle avait été faite il y a `jours` jours et `heures` heures. */
async function noter<T extends TypeOperation>(qui: Appel, type: T, corps: Corps<T>, jours = 0, heures = 0) {
  // Jamais avant le début du mois : les totaux du mois resteraient vides en tout début de mois.
  const debutMois = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const faiteLe = Math.max(debutMois, Date.now() - jours * JOUR - heures * 3_600_000);
  if (!appareils.has(qui)) appareils.set(qui, nouvelId());
  const envoi = {
    appareil: { id: appareils.get(qui)!, nom: "Exemple" },
    depuis: 0,
    tour: null,
    operations: [{ id: nouvelId(faiteLe), type, faiteLe, corps }],
  };
  const { refusees } = (await qui(`/entreprises/${entreprise}/synchro`, envoi)) as { refusees: { raison: string }[] };
  if (refusees[0]) throw new Error(`${type} : ${refusees[0].raison}`);
}

const [email, motDePasse, telephone] = ["directrice@exemple.ci", "exemple2026", "+2250700000001"];
const directrice = visiteur();
await directrice("/auth/sign-up/email", { name: "Estelle Aka", email, password: motDePasse });
await directrice("/auth/email-otp/verify-email", { email, otp: codes.get(email) });
await directrice("/auth/phone-number/send-otp", { phoneNumber: telephone });
await directrice("/auth/phone-number/verify", { phoneNumber: telephone, code: codes.get(telephone), updatePhoneNumber: true });
await directrice(`/entreprises/${entreprise}`, { nom: "Lagune Services", metier: "bureau", taille: "entreprise" }, "PUT");
await directrice(`/entreprises/${entreprise}`, { adresse: "Cocody, Abidjan", telephone: "07 00 00 00 01" }, "PATCH");

const PERSONNEL: [string, string, string, Acces | null, number][] = [
  ["Awa Koné", "Directrice adjointe", "Direction", "gerant", 600_000],
  ["Nadège Yapi", "Comptable", "Comptabilité", "comptable", 350_000],
  ["Serge Yao", "Chauffeur", "Transport", "employe", 150_000],
  ["Mariam Touré", "Assistante", "Direction", "employe", 180_000],
  ["Issa Bamba", "Technicien", "Technique", "employe", 220_000],
  ["Clarisse N’Dri", "Commerciale", "Commercial", "employe", 250_000],
  ["Adama Traoré", "Gardien", "Accueil et sécurité", "gardien", 100_000],
  ["Marthe Kouamé", "Agente d’entretien", "Accueil et sécurité", null, 90_000],
];
const equipe = new Map<string, { id: string; nom: string; appel: Appel | null; numero: string }>();
for (const [i, [nom, poste, service, acces, salaire]] of PERSONNEL.entries()) {
  const id = nouvelId();
  const numero = `+22505000000${String(i + 1).padStart(2, "0")}`;
  const affectations = [{ entrepriseId: entreprise, poste, service, acces }];
  await directrice(`/personnel/${id}`, { nom, telephone: numero, affectations, payeePar: entreprise, salaire }, "PUT");
  let appel: Appel | null = null;
  if (acces) {
    appel = visiteur();
    await appel("/auth/phone-number/send-otp", { phoneNumber: numero });
    await appel("/auth/phone-number/verify", { phoneNumber: numero, code: codes.get(numero) });
  }
  equipe.set(nom.split(" ")[0]!, { id, nom, appel, numero });
}
const fiche = (prenom: string) => {
  const { id, nom } = equipe.get(prenom)!;
  return { id, nom };
};
const telephoneDe = (prenom: string) => equipe.get(prenom)!.appel!;
const nadege = telephoneDe("Nadège");
const adama = telephoneDe("Adama");

for (const [vers, montant] of [
  ["banque", 8_450_000],
  ["orange", 780_000],
  ["wave", 450_000],
  ["especes", 600_000],
] as const)
  await noter(nadege, "fonds.mouvement", { montant, de: null, vers, motif: "Argent de départ" }, 24);

type Genre = "achat" | "avance";
/** Une demande menée jusqu'à l'étape voulue. Âge en jours. */
async function demander(
  prenom: string,
  genre: Genre,
  motif: string,
  detail: string,
  montant: number,
  jours: number,
  jusque: "attente" | "validee" | "refusee" | "payee",
  moyen: Corps<"demande.payee">["moyen"] = "especes",
) {
  const demandeur = fiche(prenom);
  const demandeId = nouvelId();
  const base = { demandeId, genre, motif, detail, montant, demandeur };
  // Le numéro du bon vient d'ordinaire de l'appareil.
  const numero = `D02-${String(++bons).padStart(6, "0")}`;
  await noter(equipe.get(prenom)!.appel ?? nadege, "demande.faite", { ...base, numero }, jours, 3);
  if (jusque === "attente") return;
  const accord = jusque !== "refusee";
  await noter(
    directrice,
    "demande.decidee",
    { demandeId, demandeur, accord, raison: accord ? "" : "On garde l’ancien jusqu’en janvier" },
    jours,
    2,
  );
  if (jusque === "payee") await noter(nadege, "demande.payee", { ...base, moyen }, jours, 1);
}
let bons = 0;
await demander("Serge", "achat", "Carburant, transport", "Plein du véhicule de livraison", 45_000, 20, "payee");
await demander("Issa", "achat", "Réparation, entretien", "Climatiseur de la salle de réunion", 85_000, 17, "payee", "orange");
await demander("Clarisse", "achat", "Mission, déplacement", "Visite de clients à San-Pédro", 120_000, 14, "payee", "wave");
await demander("Mariam", "achat", "Fournitures", "Téléphone de bureau", 65_000, 12, "refusee");
await demander("Marthe", "avance", MOTIF_AVANCE, "", 30_000, 10, "payee");
await demander("Serge", "avance", MOTIF_AVANCE, "", 50_000, 8, "payee", "orange");
await demander("Serge", "achat", "Carburant, transport", "Livraison à Yamoussoukro", 40_000, 5, "payee");
await demander("Issa", "achat", "Fournitures", "Câbles et prises", 38_500, 1, "validee");
await demander("Serge", "achat", "Carburant, transport", "Livraison à Bouaké", 75_000, 0, "attente");
await demander("Mariam", "achat", "Fournitures", "Papier et encre pour l’imprimante", 32_000, 0, "attente");
await demander("Clarisse", "avance", MOTIF_AVANCE, "", 60_000, 0, "attente");

await noter(nadege, "depense", { montant: 350_000, motif: "Loyer", moyen: "banque" }, 22);
await noter(nadege, "depense", { montant: 64_000, motif: "Électricité, eau", moyen: "orange" }, 11);
await noter(nadege, "fonds.mouvement", { montant: 200_000, de: "banque", vers: "especes", motif: "Retrait à la banque" }, 6);
const vendre = (nom: string, prix: number, moyen: Corps<"demande.payee">["moyen"], jours: number) =>
  noter(
    nadege,
    "vente",
    { lignes: [{ articleId: null, nom, prix, quantite: 1 }], total: prix, paiement: { genre: "comptant", moyen } },
    jours,
  );
await vendre("Contrat d’entretien, clinique", 1_250_000, "banque", 9);
await vendre("Installation, agence de Marcory", 480_000, "wave", 3);

const visite = async (nom: string, prenom: string | null, motif: string, jours: number, heures: number, duree: number | null) => {
  const visiteId = nouvelId();
  const hote = prenom ? fiche(prenom) : null;
  await noter(adama, "visite.arrivee", { visiteId, nom, hote, motif }, jours, heures);
  if (duree !== null) await noter(adama, "visite.depart", { visiteId, hote }, jours, heures - duree);
};
await visite("Mme Diallo", "Nadège", "Dépôt de facture", 1, 5, 1);
await visite("Coursier", null, "Colis", 1, 3, 0.1);
await visite("M. Kouassi", "Clarisse", "Devis", 0, 0.6, null);
await visite("M. Ehui", "Issa", "Livraison de matériel", 0, 0.2, null);

console.log(`Exemple prêt.
Directrice : ${email}, mot de passe ${motDePasse}
Employés, par numéro (le code s'affiche dans la console du serveur) :
${[...equipe.values()].map((p) => `  ${p.nom} : ${p.numero.slice(4)}${p.appel ? "" : " (sans accès)"}`).join("\n")}`);
process.exit(0);
