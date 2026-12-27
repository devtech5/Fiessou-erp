import { z } from "zod";

import { id, libelle, schemaLigne } from "../champs.ts";
import type { Base } from "../depot.ts";
import { schemaTelephone } from "../telephone.ts";
import { ecrireFiche, MAJ, type Extension } from "./extension.ts";

export const FORMES = { ronde: "Ronde", carree: "Carrée", longue: "Longue" } as const;
export type Forme = keyof typeof FORMES;
/** Où part la commande : la cuisine et le bar ont chacun leur liste. */
export const POSTES = { cuisine: "Cuisine", bar: "Bar" } as const;
export type Poste = keyof typeof POSTES;
export const RUBRIQUES = ["Entrées", "Grillades", "Plats", "Accompagnements", "Desserts", "Boissons"];

/** Le plan se mesure en millièmes de la largeur de la salle : il garde sa forme sur tout écran. */
const position = z.int().min(0).max(4000);
const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Assez petite pour voyager dans le journal, donc visible aussi sans Internet. */
export const PHOTO_MAX = 36_000;

export const corpsRestaurant = {
  "table.enregistree": z.object({
    tableId: id,
    nom: z.string().trim().min(1).max(20),
    salle: z.string().trim().min(1).max(40),
    places: z.int().min(1).max(30),
    forme: z.enum(Object.keys(FORMES) as [Forme, ...Forme[]]),
    x: position,
    y: position,
    retire: z.boolean(),
  }),
  /** Un plat est un article : même nom, même prix, même stock. Le menu n'ajoute que sa place et sa description. */
  "plat.enregistre": z.object({
    articleId: id,
    rubrique: z.string().trim().min(1).max(40),
    description: z.string().trim().max(300),
    poste: z.enum(Object.keys(POSTES) as [Poste, ...Poste[]]),
  }),
  "plat.photo": z.object({
    articleId: id,
    image: z
      .string()
      .max(PHOTO_MAX)
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
  }),
  /** Vaut pour un jour seulement : le lendemain, le plat revient tout seul. */
  "plat.epuise": z.object({ articleId: id, jour, epuise: z.boolean() }),
  /** Un bon part vers la cuisine ou le bar. Une commande en compte autant qu'on veut. */
  "commande.bon": z
    .object({
      bonId: id,
      commandeId: id,
      tableId: id.nullable(),
      /** Nom donné pour une commande à emporter. */
      nom: libelle.nullable(),
      poste: z.enum(Object.keys(POSTES) as [Poste, ...Poste[]]),
      lignes: z
        .array(schemaLigne.extend({ ligneId: id, note: z.string().trim().max(120) }))
        .min(1)
        .max(50),
    })
    .refine((b) => b.tableId || b.nom, "Une commande va à une table, ou porte un nom"),
  "bon.etat": z.object({ bonId: id, etat: z.enum(["prepare", "pret", "servi"]) }),
  "commande.deplacee": z.object({ commandeId: id, tableId: id }),
  "ligne.annulee": z.object({ ligneId: id, motif: libelle }),
  "reservation.enregistree": z.object({
    reservationId: id,
    nom: libelle,
    telephone: schemaTelephone.nullable(),
    personnes: z.int().min(1).max(200),
    /** L'heure prévue, en millisecondes. */
    debut: z.int().positive(),
    /** Peut se choisir plus tard. */
    tableId: id.nullable(),
    note: z.string().trim().max(200),
  }),
  "reservation.etat": z.object({ reservationId: id, etat: z.enum(["attendue", "arrivee", "absente", "annulee"]) }),
} as const;

export interface TableSalle {
  id: string;
  nom: string;
  salle: string;
  places: number;
  forme: Forme;
  x: number;
  y: number;
}
export interface Plat {
  id: string;
  nom: string;
  prix: number;
  rubrique: string;
  description: string;
  poste: Poste;
  /** Version de la photo, ou null. L'image se lit à part, une seule fois. */
  photo: string | null;
  epuise: boolean;
}
export type EtatBon = "prepare" | "pret" | "servi";
export interface LigneCommande {
  id: string;
  commandeId: string;
  bonId: string;
  tableId: string | null;
  /** Nom de la commande à emporter. */
  client: string | null;
  poste: Poste;
  articleId: string | null;
  nom: string;
  prix: number;
  quantite: number;
  note: string;
  le: number;
  auteur: string | null;
  etat: EtatBon;
  soldee: boolean;
}
export type EtatReservation = "attendue" | "arrivee" | "absente" | "annulee";
export interface Reservation {
  id: string;
  nom: string;
  telephone: string | null;
  personnes: number;
  debut: number;
  tableId: string | null;
  note: string;
  etat: EtatReservation;
}
export interface EtatRestaurant {
  tables: TableSalle[];
  plats: Plat[];
  /** Ce qui reste à payer, et ce qui reste à servir. */
  lignes: LigneCommande[];
  /** D'aujourd'hui et des jours suivants, sans celles qui sont annulées. */
  reservations: Reservation[];
}

export const extensionRestaurant: Extension = {
  tables: {
    resto_table: `id TEXT PRIMARY KEY, nom TEXT NOT NULL, salle TEXT NOT NULL, places INTEGER NOT NULL, forme TEXT NOT NULL,
      x INTEGER NOT NULL, y INTEGER NOT NULL, retire INTEGER NOT NULL, ${MAJ}`,
    resto_plat: `article_id TEXT PRIMARY KEY, rubrique TEXT NOT NULL, description TEXT NOT NULL, poste TEXT NOT NULL, ${MAJ}`,
    resto_photo: `article_id TEXT PRIMARY KEY, image TEXT NOT NULL, ${MAJ}`,
    resto_epuise: `article_id TEXT NOT NULL, jour TEXT NOT NULL, epuise INTEGER NOT NULL, ${MAJ}, PRIMARY KEY (article_id, jour)`,
    resto_ligne: `id TEXT PRIMARY KEY, op_id TEXT NOT NULL, commande_id TEXT NOT NULL, bon_id TEXT NOT NULL, table_id TEXT, client TEXT,
      poste TEXT NOT NULL, article_id TEXT, nom TEXT NOT NULL, prix INTEGER NOT NULL, quantite INTEGER NOT NULL, note TEXT NOT NULL, le INTEGER NOT NULL`,
    resto_bon: `bon_id TEXT PRIMARY KEY, etat TEXT NOT NULL, ${MAJ}`,
    resto_deplacement: `commande_id TEXT PRIMARY KEY, table_id TEXT NOT NULL, ${MAJ}`,
    resto_reservation: `id TEXT PRIMARY KEY, nom TEXT NOT NULL, telephone TEXT, personnes INTEGER NOT NULL, debut INTEGER NOT NULL,
      table_id TEXT, note TEXT NOT NULL, ${MAJ}`,
    resto_venue: `reservation_id TEXT PRIMARY KEY, etat TEXT NOT NULL, ${MAJ}`,
    resto_fin: `ligne_id TEXT PRIMARY KEY, genre TEXT NOT NULL`,
  },
  async appliquer(base, op) {
    switch (op.type) {
      case "table.enregistree": {
        const { tableId, retire, ...t } = op.corps;
        return ecrireFiche(base, "resto_table", ["id"], op, { id: tableId, ...t, retire: retire ? 1 : 0 });
      }
      case "plat.enregistre": {
        const { articleId, ...p } = op.corps;
        return ecrireFiche(base, "resto_plat", ["article_id"], op, { article_id: articleId, ...p });
      }
      case "plat.photo":
        return ecrireFiche(base, "resto_photo", ["article_id"], op, { article_id: op.corps.articleId, image: op.corps.image });
      case "plat.epuise": {
        const { articleId, jour, epuise } = op.corps;
        return ecrireFiche(base, "resto_epuise", ["article_id", "jour"], op, { article_id: articleId, jour, epuise: epuise ? 1 : 0 });
      }
      case "commande.bon": {
        const { bonId, commandeId, tableId, nom, poste, lignes } = op.corps;
        for (const l of lignes)
          await base.ecrire(`INSERT OR IGNORE INTO resto_ligne VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            l.ligneId,
            op.id,
            commandeId,
            bonId,
            tableId,
            nom,
            poste,
            l.articleId,
            l.nom,
            l.prix,
            l.quantite,
            l.note,
            op.faiteLe,
          ]);
        return;
      }
      case "bon.etat":
        return ecrireFiche(base, "resto_bon", ["bon_id"], op, { bon_id: op.corps.bonId, etat: op.corps.etat });
      case "commande.deplacee":
        return ecrireFiche(base, "resto_deplacement", ["commande_id"], op, {
          commande_id: op.corps.commandeId,
          table_id: op.corps.tableId,
        });
      case "reservation.enregistree": {
        const { reservationId, tableId, ...r } = op.corps;
        return ecrireFiche(base, "resto_reservation", ["id"], op, { id: reservationId, table_id: tableId, ...r });
      }
      case "reservation.etat":
        return ecrireFiche(base, "resto_venue", ["reservation_id"], op, { reservation_id: op.corps.reservationId, etat: op.corps.etat });
      case "ligne.annulee":
        return base.ecrire(`INSERT OR IGNORE INTO resto_fin VALUES (?, 'annulee')`, [op.corps.ligneId]);
      case "vente":
        for (const ligne of op.corps.regle)
          await base.ecrire(`INSERT INTO resto_fin VALUES (?, 'payee') ON CONFLICT (ligne_id) DO UPDATE SET genre = 'payee'`, [ligne]);
    }
  },
};

/** `jour` : la date du jour sur l'appareil, pour les plats épuisés. `debutJour` : son premier instant. */
export async function lireRestaurant(base: Base, jour: string, debutJour: number): Promise<EtatRestaurant> {
  const plats = await base.lire<Omit<Plat, "epuise"> & { epuise: number | null }>(
    `SELECT a.id, a.nom, a.prix, p.rubrique, p.description, p.poste, i.maj_op AS photo, e.epuise
     FROM resto_plat p JOIN article a ON a.id = p.article_id LEFT JOIN resto_photo i ON i.article_id = a.id
     LEFT JOIN resto_epuise e ON e.article_id = a.id AND e.jour = ?
     WHERE a.retire = 0 ORDER BY a.nom COLLATE NOCASE`,
    [jour],
  );
  const rang = (r: string) => (RUBRIQUES.includes(r) ? RUBRIQUES.indexOf(r) : RUBRIQUES.length);
  const lignes = await base.lire<Omit<LigneCommande, "soldee"> & { soldee: number }>(
    `SELECT l.id, l.commande_id AS commandeId, l.bon_id AS bonId, coalesce(d.table_id, l.table_id) AS tableId, l.client, l.poste,
            l.article_id AS articleId, l.nom, l.prix, l.quantite, l.note, l.le, o.auteur, coalesce(b.etat, 'prepare') AS etat,
            f.genre IS NOT NULL AS soldee
     FROM resto_ligne l JOIN operation o ON o.id = l.op_id
     LEFT JOIN resto_bon b ON b.bon_id = l.bon_id LEFT JOIN resto_deplacement d ON d.commande_id = l.commande_id
     LEFT JOIN resto_fin f ON f.ligne_id = l.id
     WHERE f.genre IS NULL OR (f.genre = 'payee' AND coalesce(b.etat, 'prepare') <> 'servi')
     ORDER BY l.le, l.op_id, l.rowid`,
  );
  return {
    tables: await base.lire<TableSalle>(
      `SELECT id, nom, salle, places, forme, x, y FROM resto_table WHERE retire = 0 ORDER BY salle, length(nom), nom`,
    ),
    plats: plats
      .map((p) => ({ ...p, epuise: p.epuise === 1 }))
      .sort((a, b) => rang(a.rubrique) - rang(b.rubrique) || a.rubrique.localeCompare(b.rubrique, "fr")),
    lignes: lignes.map((l) => ({ ...l, soldee: l.soldee === 1 })),
    // Un maquis ouvert après minuit garde les réservations de la soirée.
    reservations: await base.lire<Reservation>(
      `SELECT r.id, r.nom, r.telephone, r.personnes, r.debut, r.table_id AS tableId, r.note, coalesce(v.etat, 'attendue') AS etat
       FROM resto_reservation r LEFT JOIN resto_venue v ON v.reservation_id = r.id
       WHERE r.debut >= ? AND coalesce(v.etat, 'attendue') <> 'annulee' ORDER BY r.debut, r.id`,
      [debutJour - 6 * HEURE],
    ),
  };
}

const HEURE = 3_600_000;
/** Le temps qu'une table reste prise. */
export const DUREE_REPAS = 2 * HEURE;
const occupe = (r: Reservation) => r.tableId !== null && (r.etat === "attendue" || r.etat === "arrivee");

/** Les tables libres à cette heure, de la plus petite qui suffit à la plus grande. */
export function tablesLibres(
  { tables, reservations }: Pick<EtatRestaurant, "tables" | "reservations">,
  { debut, personnes, sauf }: { debut: number; personnes: number; sauf?: string },
): TableSalle[] {
  const prises = new Set(
    reservations.filter((r) => r.id !== sauf && occupe(r) && Math.abs(r.debut - debut) < DUREE_REPAS).map((r) => r.tableId),
  );
  return tables.filter((t) => t.places >= personnes && !prises.has(t.id)).sort((a, b) => a.places - b.places);
}

/** Deux appareils sans Internet peuvent promettre la même table : on le montre, quelqu'un tranche. */
export const enConflit = (r: Reservation, toutes: Reservation[]) =>
  occupe(r) && toutes.some((a) => a.id !== r.id && a.tableId === r.tableId && occupe(a) && Math.abs(a.debut - r.debut) < DUREE_REPAS);

/** La réservation à annoncer sur le plan : celle attendue bientôt, ou en retard. */
export const reservationProche = (tableId: string, toutes: Reservation[], maintenant: number) =>
  toutes.find((r) => r.tableId === tableId && r.etat === "attendue" && Math.abs(r.debut - maintenant) < DUREE_REPAS);

/** « En retard » se calcule, et ne se note pas : personne n'a à y penser. */
export const enRetard = (r: Reservation, maintenant: number) => r.etat === "attendue" && maintenant - r.debut > HEURE / 4;

export interface Zone {
  nom: string;
  tables: number;
  places: number;
}
/** Propose un plan à partir de quelques réponses. Chacun déplace ensuite ses tables. */
export function dessinerPlan(zones: Zone[]): Omit<TableSalle, "id">[] {
  let numero = 0;
  return zones.flatMap((z) => {
    const forme: Forme = z.places <= 2 ? "ronde" : z.places <= 4 ? "carree" : "longue";
    const parRang = forme === "longue" ? 2 : 3;
    return Array.from({ length: z.tables }, (_, i) => ({
      nom: String(++numero),
      salle: z.nom,
      places: z.places,
      forme,
      x: Math.round((1000 / parRang) * ((i % parRang) + 0.5)),
      y: 170 + 300 * Math.floor(i / parRang),
    }));
  });
}
