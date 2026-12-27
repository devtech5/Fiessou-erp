import type { Corps, TypeOperation } from "./operations.ts";
import { nouvelId } from "./ids.ts";
import { normaliserTelephone } from "./telephone.ts";

/**
 * L'import de l'existant, repris du module Démarrage de Maria Suite : clients
 * et ce qu'ils doivent déjà, articles et leur stock, fournisseurs.
 *
 * Un fichier passe en entier ou pas du tout. Ce qui existe déjà est laissé
 * de côté : le même fichier importé deux fois ne double rien.
 */

/** Sans accents, minuscules, espaces et tirets en soulignés : « Prix vente » devient prix_vente. */
export const normaliserEntete = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-.'’/]+/g, "_")
    .replace(/^_+|_+$/g, "");

type LigneCsv = { numero: number; valeurs: Record<string, string> };

/** Lit un CSV tel qu'Excel l'enregistre en français : « ; », « , » ou tabulation, guillemets, fins de ligne Windows. */
export function lireCsv(texte: string): LigneCsv[] {
  const propre = texte.replace(/^\uFEFF/, "");
  const premiere = propre.split(/\r?\n/, 1)[0] ?? "";
  const separateur = [";", "\t", ","].map((s) => ({ s, n: premiere.split(s).length })).sort((a, b) => b.n - a.n)[0]!.s;

  const lignes: string[][] = [];
  let champ = "";
  let courant: string[] = [];
  let guillemets = false;
  const finir = () => {
    courant.push(champ);
    lignes.push(courant);
    courant = [];
    champ = "";
  };
  for (let i = 0; i < propre.length; i++) {
    const c = propre[i]!;
    if (guillemets) {
      if (c === '"' && propre[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === separateur) {
      courant.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && propre[i + 1] === "\n") i++;
      finir();
    } else champ += c;
  }
  if (champ !== "" || courant.length > 0) finir();

  const [tete = [], ...corps] = lignes;
  const entetes = tete.map(normaliserEntete);
  return corps
    .map((l, i) => ({ numero: i + 2, valeurs: Object.fromEntries(entetes.map((e, j) => [e, (l[j] ?? "").trim()])) }))
    .filter((l) => Object.values(l.valeurs).some((v) => v !== ""));
}

/** « 1 250 000 », « 1.250.000 F » → 1250000. Vide → 0. Refuse les centimes : le franc CFA n'en a pas. */
export function lireMontant(saisie: string): number | null {
  const t = saisie.replace(/[\s\u00a0\u202f]/g, "").replace(/F(CFA)?$/i, "");
  if (t === "") return 0;
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replaceAll(".", ""));
  return /^\d{1,12}$/.test(t) ? Number(t) : null;
}

export const IMPORTS = {
  clients: {
    nom: "Clients",
    colonnes: "nom ; telephone ; solde",
    modele: [
      ["nom", "telephone", "solde"],
      ["Client Exemple", "07 00 00 00 10", "25000"],
    ],
  },
  articles: {
    nom: "Articles et stock",
    colonnes: "nom ; prix_vente ; stock",
    modele: [
      ["nom", "prix_vente", "stock"],
      ["Rame de papier A4", "3500", "40"],
    ],
  },
  fournisseurs: {
    nom: "Fournisseurs",
    colonnes: "nom ; contact ; telephone ; email ; adresse ; ncc ; secteur ; delai",
    modele: [
      ["nom", "contact", "telephone", "email", "adresse", "ncc", "secteur", "delai"],
      ["Fournisseur Exemple", "Mme Exemple", "05 00 00 00 20", "contact@exemple.ci", "Treichville, Abidjan", "", "Papeterie", "30"],
    ],
  },
} as const;
export type Import = keyof typeof IMPORTS;

type Op = { [T in TypeOperation]: { type: T; corps: Corps<T> } }[TypeOperation];
export interface Reprise {
  operations: Op[];
  /** Combien de lignes entreront. */
  lues: number;
  /** Déjà présents : laissés de côté. */
  connus: string[];
  anomalies: { ligne: number; message: string }[];
}
export const LIGNES_IMPORT_MAX = 2000;

export function preparerImport(
  genre: Import,
  texte: string,
  presents: { noms: readonly string[]; telephones?: readonly string[]; par: { id: string; nom: string } | null },
): Reprise {
  const r: Reprise = { operations: [], lues: 0, connus: [], anomalies: [] };
  const lignes = lireCsv(texte);
  if (lignes.length === 0) r.anomalies.push({ ligne: 1, message: "Le fichier est vide." });
  if (lignes.length > LIGNES_IMPORT_MAX)
    return {
      ...r,
      anomalies: [{ ligne: LIGNES_IMPORT_MAX, message: `${LIGNES_IMPORT_MAX} lignes au plus par fichier. Coupez-le en plusieurs.` }],
    };
  const cle = (nom: string) => normaliserEntete(nom);
  const noms = new Set(presents.noms.map(cle));
  const telephones = new Set(presents.telephones ?? []);
  const vus = new Set<string>();

  for (const { numero, valeurs: v } of lignes) {
    const lire = (...cles: string[]) => cles.map((c) => v[c]).find((x) => x) ?? "";
    const refuser = (message: string) => r.anomalies.push({ ligne: numero, message });
    const nom = lire("nom", "designation", "raison_sociale", "client", "fournisseur", "article", "libelle");
    if (!nom) refuser("Nom manquant.");
    else if (nom.length > 160) refuser("Nom trop long : 160 caractères au plus.");
    else if (vus.has(cle(nom))) refuser(`« ${nom} » est deux fois dans le fichier.`);
    else {
      vus.add(cle(nom));
      const connu = () => (r.connus.push(nom), true);
      if (genre === "clients") {
        const saisi = lire("telephone", "tel", "contact", "numero");
        const telephone = saisi ? normaliserTelephone(saisi) : null;
        const solde = lireMontant(lire("solde", "creance", "dette", "montant_du"));
        if (saisi && !telephone) refuser(`Numéro mobile mal écrit : « ${saisi} ».`);
        else if (solde === null) refuser("Solde illisible : francs entiers, sans centimes.");
        else if (noms.has(cle(nom)) || (telephone && telephones.has(telephone))) connu();
        else {
          const client = { id: nouvelId(), nom };
          r.lues++;
          r.operations.push({ type: "client.enregistre", corps: { clientId: client.id, nom, telephone, retire: false } });
          if (solde > 0) r.operations.push({ type: "credit.repris", corps: { client, montant: solde } });
        }
      } else if (genre === "articles") {
        const prix = lireMontant(lire("prix_vente", "prix", "prix_de_vente", "pv"));
        const saisi = lire("stock", "quantite", "qte");
        const stock = lireMontant(saisi);
        if (prix === null) refuser("Prix illisible : francs entiers, sans centimes.");
        else if (stock === null || stock > 1_000_000) refuser(`Quantité illisible : « ${saisi} ».`);
        else if (noms.has(cle(nom))) connu();
        else {
          const articleId = nouvelId();
          r.lues++;
          r.operations.push({ type: "article.enregistre", corps: { articleId, nom, prix, retire: false } });
          // Sans quantité, l'article se vend sans limite jusqu'au premier inventaire.
          if (saisi) r.operations.push({ type: "stock.mouvement", corps: { articleId, ecart: stock, motif: "comptage" } });
        }
      } else {
        const delai = lireMontant(lire("delai", "delai_reglement"));
        if (delai === null) refuser("Délai illisible : un nombre de jours.");
        else if (noms.has(cle(nom))) connu();
        else {
          const champs = Object.fromEntries(
            ["contact", "telephone", "email", "adresse", "ncc", "secteur"].map((c) => [c, lire(c).slice(0, 300)]).filter(([, x]) => x),
          );
          r.lues++;
          r.operations.push({
            type: "fiche.creee",
            corps: {
              registre: "fournisseurs",
              ficheId: nouvelId(),
              pour: presents.par ? [presents.par.id] : [],
              par: presents.par,
              valeurs: { nom, ...champs, ...(delai > 0 ? { delai } : {}) },
            },
          });
        }
      }
    }
  }
  return r;
}

/** Excel français enregistre souvent en Windows-1252 : on le reconnaît à ce qui n'est pas de l'UTF-8. */
export function decoderTexte(octets: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}
