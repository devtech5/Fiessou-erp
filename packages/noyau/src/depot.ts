import { bilan } from "./bilan.ts";
import { nouvelId } from "./ids.ts";
import { lireCaisse, type EtatCaisse } from "./metiers/cloture.ts";
import { lireComptabilite } from "./metiers/comptabilite.ts";
import { avecDemandes, avecFiches, libelleDemande, lireAvance, lireBureau, MOTIF_AVANCE, type Bureau } from "./metiers/entreprise.ts";
import type { Passee, Qui } from "./metiers/extension.ts";
import { avecFactures, lirePieces, type Piece } from "./metiers/factures.ts";
import { EXTENSIONS } from "./metiers/index.ts";
import { lireConversations, type Conversation } from "./metiers/messagerie.ts";
import { avecMobile, lireMobile, lireTransactions, type EtatMobile, type FiltreTransactions } from "./metiers/mobile.ts";
import { lirePaie, ORGANISMES, type Paie } from "./metiers/paie.ts";
import { lireFiches, type Fiche } from "./metiers/registres.ts";
import { lireRh, type Rh } from "./metiers/presences.ts";
import { lireRestaurant, type EtatRestaurant } from "./metiers/restaurant.ts";
import { lireRevients, type Revient } from "./metiers/revient.ts";
import {
  avecLots,
  lireDepots,
  lireDetails,
  lireLots,
  MOTIFS_SORTIE,
  niveauPeremption,
  type Depots,
  type DetailArticle,
  type Lot,
} from "./metiers/stock.ts";
import { aRestaurant } from "./modules.ts";
import { jourDe, libelleMois } from "./calendrier.ts";
import { MOYENS } from "./champs.ts";
import { effetsStock, schemaOperation, type Corps, type Operation, type TypeOperation } from "./operations.ts";
import { peutNoter, peutVoir, voitTout } from "./droits.ts";
import type { Entreprise } from "./profil.ts";
import { numeroTicket, type Ticket } from "./ticket.ts";
import { nomComplet } from "./variantes.ts";
import type { Envoi, OperationRecue, Reponse } from "./synchro.ts";

export type Valeur = string | number | null;

/**
 * La base SQLite de l'appareil. Une implémentation par plateforme : SQLite
 * dans le navigateur aujourd'hui, Capacitor et Electron ensuite.
 */
export interface Base {
  lire<T>(sql: string, params?: Valeur[]): Promise<T[]>;
  ecrire(sql: string, params?: Valeur[]): Promise<void>;
}

export interface Article {
  id: string;
  nom: string;
  prix: number;
  modeleId: string | null;
  variante: string | null;
  /** Faux tant que personne n'a compté cet article : il se vend alors sans limite. */
  suivi: boolean;
  stock: number;
  /** Ce que CET appareil peut encore vendre sans réseau. */
  disponible: number;
  /** Périmé, encore en stock : compté, mais pas à vendre. */
  perime: number;
  /** Référence, code-barres, marque… Null tant que personne ne l'a rempli. */
  detail: DetailArticle | null;
  /** Coût de revient. Null s'il n'est pas connu, ou pas montré à cette personne. */
  cout: number | null;
}

export interface Ecriture {
  id: string;
  genre: "vente" | "credit" | "depense" | "reglement" | "commission";
  libelle: string;
  motif: string | null;
  montant: number;
  moyen: string;
  le: number;
  client: string | null;
  clientId: string | null;
  personneId: string | null;
  /** Qui l'a noté. */
  auteur: string | null;
  attente: boolean;
}

export interface Client {
  id: string;
  nom: string;
  telephone: string | null;
  /** Ce que ce client doit encore, et depuis quand. */
  du: number;
  depuis: number | null;
}

export interface Etat {
  entreprise: Entreprise | null;
  articles: Article[];
  jour: { encaisse: number; depense: number; ecritures: Ecriture[] };
  clients: Client[];
  /** Null tant que l'activité est trop petite pour en avoir besoin. */
  bureau: Bureau | null;
  /** Présences, permissions et congés. Null comme le bureau. */
  rh: Rh | null;
  paie: Paie | null;
  /** Devis et factures. Vide si l'activité ou la personne n'en fait pas. */
  pieces: Piece[];
  /** Projets, tâches, véhicules, courrier : tout ce qui se tient en registre. */
  fiches: Fiche[];
  /** Discussions et groupes de cette personne, la plus récente d'abord. */
  conversations: Conversation[];
  /** Null si l'activité n'a pas de restaurant. */
  restaurant: EtatRestaurant | null;
  /** Null si l'activité n'est pas un point mobile money. */
  mobile: EtatMobile | null;
  /** Les lots reçus et ce qu'il en reste. */
  lots: Lot[];
  depots: Depots;
  caisse: EtatCaisse;
  revients: Revient[];
  attente: number;
  refus: { id: string; raison: string }[];
  derniereSynchro: number | null;
  appareilId: string;
  appareils: Reponse["appareils"];
}

/** À augmenter quand une table déduite change : elle est alors refaite depuis le journal. */
const VERSION = 12;
const DEDUITES = ["article", "stock", "client", "ecriture", ...EXTENSIONS.flatMap((x) => Object.keys(x.tables))];

const TABLES = [
  `CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS operation (
     id TEXT PRIMARY KEY, type TEXT NOT NULL, corps TEXT NOT NULL, faite_le INTEGER NOT NULL,
     appareil_id TEXT NOT NULL, rang INTEGER, refus TEXT, auteur TEXT)`,
  `CREATE INDEX IF NOT EXISTS operation_attente ON operation (id) WHERE rang IS NULL AND refus IS NULL`,
  `CREATE INDEX IF NOT EXISTS operation_type ON operation (type)`,
  `CREATE TABLE IF NOT EXISTS article (
     id TEXT PRIMARY KEY, nom TEXT NOT NULL, prix INTEGER NOT NULL, retire INTEGER NOT NULL,
     maj_le INTEGER NOT NULL, maj_op TEXT NOT NULL, modele_id TEXT, variante TEXT)`,
  `CREATE TABLE IF NOT EXISTS stock (article_id TEXT PRIMARY KEY, quantite INTEGER NOT NULL, suivi INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS client (
     id TEXT PRIMARY KEY, nom TEXT NOT NULL, telephone TEXT, retire INTEGER NOT NULL,
     maj_le INTEGER NOT NULL, maj_op TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS part (article_id TEXT PRIMARY KEY, quantite INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ecriture (
     id TEXT PRIMARY KEY, genre TEXT NOT NULL, libelle TEXT NOT NULL, montant INTEGER NOT NULL,
     moyen TEXT NOT NULL, le INTEGER NOT NULL, motif TEXT, client TEXT, client_id TEXT, personne_id TEXT)`,
  `CREATE INDEX IF NOT EXISTS ecriture_le ON ecriture (le)`,
  ...EXTENSIONS.flatMap((x) => Object.entries(x.tables).map(([nom, colonnes]) => `CREATE TABLE IF NOT EXISTS ${nom} (${colonnes})`)),
  `CREATE INDEX IF NOT EXISTS ecriture_client ON ecriture (client_id) WHERE client_id IS NOT NULL`,
];

const quiEst = (e: Entreprise): Qui => ({ role: e.role, personneId: e.moi?.id ?? null });
const debutDuMois = (jour: number) => {
  const j = new Date(jour);
  return new Date(j.getFullYear(), j.getMonth(), 1).getTime();
};
/** Ce qui a fait bouger le stock, en mots. */
function libelleMouvement(op: Operation): string {
  switch (op.type) {
    case "vente":
      return `Ticket ${op.corps.numero ?? ""}`.trim();
    case "piece.emise":
      return `Facture ${op.corps.numero ?? ""}`.trim();
    case "piece.annulee":
      return `Avoir ${op.corps.numero ?? ""}`.trim();
    case "lot.sorti":
      return MOTIFS_SORTIE[op.corps.motif];
    case "stock.mouvement":
      return { entree: "Entrée en stock", comptage: "Inventaire", perte: "Perte", retour: "Retour au fournisseur" }[op.corps.motif];
    default:
      return "Réception";
  }
}
type Quelquun = { id: string; nom: string };
type LigneOperation = { id: string; type: string; corps: string; faite_le: number };
const lireOperation = (l: LigneOperation): Operation =>
  schemaOperation.parse({ id: l.id, type: l.type, corps: JSON.parse(l.corps), faiteLe: l.faite_le });

export class Depot {
  private file: Promise<unknown> = Promise.resolve();
  private readonly base: Base;

  private constructor(base: Base) {
    this.base = base;
  }

  static async ouvrir(base: Base): Promise<Depot> {
    const depot = new Depot(base);
    await depot.transaction(async () => {
      const [{ user_version: version } = { user_version: 0 }] = await base.lire<{ user_version: number }>("PRAGMA user_version");
      if (version !== VERSION) for (const table of DEDUITES) await base.ecrire(`DROP TABLE IF EXISTS ${table}`);
      if (version === 2) await base.ecrire("ALTER TABLE operation ADD COLUMN auteur TEXT");
      for (const sql of TABLES) await base.ecrire(sql);
      if (version !== VERSION) {
        await depot.reconstruire();
        await base.ecrire(`PRAGMA user_version = ${VERSION}`);
      }
      await base.ecrire(`INSERT OR IGNORE INTO meta VALUES ('appareil', ?)`, [nouvelId()]);
    });
    return depot;
  }

  /** Une transaction à la fois : la base est partagée et ses accès sont asynchrones. */
  private transaction<T>(faire: () => Promise<T>): Promise<T> {
    const suite = this.file.then(async () => {
      await this.base.ecrire("BEGIN");
      try {
        const resultat = await faire();
        await this.base.ecrire("COMMIT");
        return resultat;
      } catch (erreur) {
        await this.base.ecrire("ROLLBACK");
        throw erreur;
      }
    });
    this.file = suite.catch(() => undefined);
    return suite;
  }

  private async meta(cle: string): Promise<string | null> {
    return (await this.base.lire<{ valeur: string }>(`SELECT valeur FROM meta WHERE cle = ?`, [cle]))[0]?.valeur ?? null;
  }

  private ecrireMeta(cle: string, valeur: string) {
    return this.base.ecrire(`INSERT INTO meta VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur`, [cle, valeur]);
  }

  /** Un dépôt ne sert qu'à une activité : deux activités ne se mélangent jamais. */
  definirEntreprise(entreprise: Entreprise) {
    return this.transaction(async () => {
      const ancienne = await this.entreprise();
      if (ancienne && ancienne.id !== entreprise.id) throw new Error("Ce dépôt appartient à une autre activité");
      await this.ranger(entreprise);
    });
  }

  /** Un rôle qui change retire de l'appareil ce qu'on n'a plus le droit de voir, ou redemande ce qui manquait. */
  private async ranger(entreprise: Entreprise) {
    const avant = await this.entreprise();
    await this.ecrireMeta("entreprise", JSON.stringify(entreprise));
    const apres = quiEst(entreprise);
    if (!avant || (avant.role === apres.role && (avant.moi?.id ?? null) === apres.personneId)) return;
    const ici = (await this.meta("appareil"))!;
    for (const l of await this.base.lire<LigneOperation>(`SELECT id, type, corps, faite_le FROM operation WHERE appareil_id <> ?`, [ici]))
      if (!peutVoir(apres, { type: l.type, corps: JSON.parse(l.corps) }))
        await this.base.ecrire(`DELETE FROM operation WHERE id = ?`, [l.id]);
    // Ce qui était caché jusqu'ici est redemandé ; ce qui est déjà là ne compte pas deux fois.
    // Un bureau qui descend de rôle avait déjà tout reçu.
    const dejaTout = voitTout(avant.role) && apres.role !== "proprietaire" && (avant.moi?.id ?? null) === apres.personneId;
    if (!dejaTout) await this.ecrireMeta("rang", "0");
    await this.reconstruire();
  }

  private async entreprise(): Promise<Entreprise | null> {
    return JSON.parse((await this.meta("entreprise")) ?? "null") as Entreprise | null;
  }

  /** Oublie tout sur cet appareil. Refuse s'il reste des opérations non envoyées, sauf si la personne l'accepte. */
  deconnecter(perdre = false) {
    return this.transaction(async () => {
      if (!perdre && (await this.compterAttente()) > 0)
        throw new Error("Synchronisez avant de vous déconnecter, sinon des ventes seraient perdues.");
      await this.vider();
    });
  }

  private async vider() {
    for (const table of ["meta", "operation", "part", ...DEDUITES]) await this.base.ecrire(`DELETE FROM ${table}`);
    await this.ecrireMeta("appareil", nouvelId());
  }

  /** Enregistre une opération sur l'appareil. Aucun réseau n'est nécessaire. */
  ajouter<T extends TypeOperation>(type: T, corps: Corps<T>, options: { forcer?: boolean } = {}): Promise<string> {
    return this.transaction(() => this.inscrire(type, corps, options.forcer));
  }

  /** Plusieurs opérations d'un coup : toutes passent, ou aucune. */
  ajouterTout(operations: { [T in TypeOperation]: { type: T; corps: Corps<T> } }[TypeOperation][]): Promise<string[]> {
    return this.transaction(async () => {
      const ids: string[] = [];
      for (const { type, corps } of operations) ids.push(await this.inscrire(type, corps));
      return ids;
    });
  }

  private async inscrire(type: TypeOperation, corps: Corps<TypeOperation>, forcer = false): Promise<string> {
    const op = schemaOperation.parse({ id: nouvelId(), type, corps, faiteLe: Date.now() });
    const entreprise = await this.entreprise();
    if (entreprise && !peutNoter(entreprise.role, op.type)) throw new Error("Votre accès ne permet pas de faire cela.");
    if (entreprise) await this.controler(op, quiEst(entreprise));
    for (const x of EXTENSIONS) {
      const papier = x.numeroter?.(op);
      if (papier) (op.corps as { numero: string | null }).numero = await this.prochainNumero(...papier);
    }
    if (op.type === "vente") {
      if (!forcer) await this.verifierParts(op);
      op.corps.numero = await this.prochainNumero();
    }
    const appareil = (await this.meta("appareil"))!;
    await this.base.ecrire(`INSERT INTO operation VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)`, [
      op.id,
      op.type,
      JSON.stringify(op.corps),
      op.faiteLe,
      appareil,
      await this.meta("auteur"),
    ]);
    await this.appliquer(op);
    return op.id;
  }

  private async controler(op: Operation, qui: Qui) {
    for (const x of EXTENSIONS) {
      if (!x.controler) continue;
      const suite = x.suite?.(op);
      const passees: Passee[] = suite
        ? (
            await this.base.lire<LigneOperation>(
              `SELECT id, type, corps, faite_le FROM operation WHERE refus IS NULL AND type LIKE ?
               AND (${suite.champs.map(() => "json_extract(corps, ?) = ?").join(" OR ")}) ORDER BY faite_le, id`,
              [`${suite.prefixe}%`, ...suite.champs.flatMap(([chemin, valeur]) => [`$.${chemin.join(".")}`, valeur])],
            )
          ).map(lireOperation)
        : [];
      const refus = x.controler(op, qui, passees);
      if (refus) throw new Error(refus.endsWith(".") ? refus : `${refus}.`);
    }
  }

  private async prochainNumero(cle = "compteur", prefixe = ""): Promise<string | null> {
    const caisse = await this.meta("caisse");
    if (!caisse) return null;
    const compteur = Number((await this.meta(cle)) ?? 0) + 1;
    await this.ecrireMeta(cle, String(compteur));
    return prefixe + numeroTicket(Number(caisse), compteur);
  }

  /** La photo jointe à une fiche. */
  photoFiche(id: string): Promise<string | null> {
    return this.transaction(
      async () =>
        (
          await this.base.lire<{ image: string }>(
            `SELECT json_extract(corps, '$.image') AS image FROM operation WHERE id = ? AND type = 'fiche.photo'`,
            [id],
          )
        )[0]?.image ?? null,
    );
  }

  photo(articleId: string): Promise<string | null> {
    return this.transaction(
      async () =>
        (await this.base.lire<{ image: string }>(`SELECT image FROM resto_photo WHERE article_id = ?`, [articleId]))[0]?.image ?? null,
    );
  }

  ticket(id: string): Promise<Ticket | null> {
    return this.transaction(async () => {
      const [ligne] = await this.base.lire<LigneOperation>(
        `SELECT * FROM operation WHERE id = ? AND type IN ('vente', 'fiche.encaissee')`,
        [id],
      );
      const op = ligne && lireOperation(ligne);
      if (op?.type === "fiche.encaissee") {
        const { libelle: nom, montant: total, ...reste } = op.corps;
        return { ...reste, total, lignes: [{ articleId: null, nom, prix: total, quantite: 1 }], faiteLe: op.faiteLe };
      }
      return op?.type === "vente" ? { ...op.corps, faiteLe: op.faiteLe } : null;
    });
  }

  private async verifierParts(op: Operation) {
    const articles = new Map((await this.articles()).map((a) => [a.id, a]));
    const demande = new Map<string, number>();
    for (const e of effetsStock(op)) demande.set(e.articleId, (demande.get(e.articleId) ?? 0) - e.ecart);
    for (const [articleId, quantite] of demande) {
      const a = articles.get(articleId);
      if (a?.suivi && quantite > a.disponible) throw new StockInsuffisant(nomComplet(a), a.disponible, a.stock);
    }
  }

  private async appliquer(op: Operation) {
    for (const x of EXTENSIONS) await x.appliquer(this.base, op);
    for (const e of effetsStock(op)) {
      await this.base.ecrire(
        `INSERT INTO stock VALUES (?, ?, ?) ON CONFLICT (article_id)
         DO UPDATE SET quantite = quantite + excluded.quantite, suivi = max(suivi, excluded.suivi)`,
        [e.articleId, e.ecart, e.suivi ? 1 : 0],
      );
      const c = op.corps as Partial<{ lotId: string; pieceId: string; client: Quelquun | null; numero: string | null }>;
      await this.base.ecrire(`INSERT INTO mouvement_stock VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
        op.id,
        e.articleId,
        e.ecart,
        op.faiteLe,
        c.lotId ?? null,
        c.pieceId ?? null,
        libelleMouvement(op),
        c.client?.nom ?? null,
      ]);
    }
    const ecrire = (
      genre: Ecriture["genre"],
      libelle: string,
      montant: number,
      moyen: string,
      lien: { motif?: string; client?: Quelquun | null; personne?: Quelquun | null } = {},
    ) =>
      this.base.ecrire(`INSERT INTO ecriture VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        op.id,
        genre,
        libelle,
        montant,
        moyen,
        op.faiteLe,
        lien.motif ?? null,
        lien.client?.nom ?? null,
        lien.client?.id ?? null,
        lien.personne?.id ?? null,
      ]);
    switch (op.type) {
      case "article.enregistre": {
        // Le changement le plus récent gagne, quel que soit l'ordre d'arrivée.
        const { articleId, nom, prix, retire, modele } = op.corps;
        await this.base.ecrire(
          `INSERT INTO article VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET
             nom = excluded.nom, prix = excluded.prix, retire = excluded.retire, maj_le = excluded.maj_le, maj_op = excluded.maj_op,
             modele_id = excluded.modele_id, variante = excluded.variante
           WHERE (excluded.maj_le, excluded.maj_op) > (maj_le, maj_op)`,
          [articleId, nom, prix, retire ? 1 : 0, op.faiteLe, op.id, modele?.id ?? null, modele?.variante ?? null],
        );
        break;
      }
      case "client.enregistre": {
        const { clientId, nom, telephone, retire } = op.corps;
        await this.base.ecrire(
          `INSERT INTO client VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET
             nom = excluded.nom, telephone = excluded.telephone, retire = excluded.retire, maj_le = excluded.maj_le, maj_op = excluded.maj_op
           WHERE (excluded.maj_le, excluded.maj_op) > (maj_le, maj_op)`,
          [clientId, nom, telephone, retire ? 1 : 0, op.faiteLe, op.id],
        );
        break;
      }
      case "vente": {
        const { lignes, total, paiement, client } = op.corps;
        const libelle = lignes.map((l) => (l.quantite > 1 ? `${l.quantite} × ${l.nom}` : l.nom)).join(", ");
        if (paiement.genre === "credit") await ecrire("credit", libelle, total, `À crédit, ${client!.nom}`, { client });
        else await ecrire("vente", libelle, total, MOYENS[paiement.moyen], { client });
        break;
      }
      case "depense":
        await ecrire(
          "depense",
          op.corps.personne ? `${op.corps.motif}, ${op.corps.personne.nom}` : op.corps.motif,
          op.corps.montant,
          MOYENS[op.corps.moyen],
          { motif: op.corps.motif, personne: op.corps.personne },
        );
        break;
      case "demande.payee": {
        const { genre, motif, demandeur, montant, moyen } = op.corps;
        const avance = genre === "avance";
        await ecrire("depense", libelleDemande(op.corps), montant, MOYENS[moyen], {
          motif: avance ? MOTIF_AVANCE : motif,
          personne: avance ? demandeur : null,
        });
        break;
      }
      case "bulletin.paye": {
        const { personne, mois, montant, moyen } = op.corps;
        if (montant > 0)
          await ecrire("depense", `Salaire de ${libelleMois(mois)}, ${personne.nom}`, montant, MOYENS[moyen], {
            motif: "Salaire",
            personne,
          });
        break;
      }
      case "cotisations.versees": {
        const { organisme, mois, montant, moyen } = op.corps;
        await ecrire("depense", `${ORGANISMES[organisme]}, ${libelleMois(mois)}`, montant, MOYENS[moyen], { motif: ORGANISMES[organisme] });
        break;
      }
      // Une facture est une vente à crédit : le client doit, jusqu'à ce qu'il règle.
      case "piece.emise": {
        const { genre, numero, objet, client, total } = op.corps;
        if (genre === "facture")
          await ecrire("credit", [`Facture ${numero ?? ""}`.trim(), objet].filter(Boolean).join(", "), total, `À crédit, ${client.nom}`, {
            client,
          });
        break;
      }
      case "piece.reglee": {
        const { client, numero, montant, moyen } = op.corps;
        await ecrire("reglement", `Facture ${numero ?? ""} payée par ${client.nom}`, montant, MOYENS[moyen], { client });
        break;
      }
      case "piece.annulee": {
        const { genre, numero, client, total } = op.corps;
        if (genre === "facture") await ecrire("credit", `Avoir ${numero ?? ""}`.trim(), -total, `Annulation, ${client.nom}`, { client });
        break;
      }
      case "fiche.reglee":
        await ecrire("depense", op.corps.libelle, op.corps.montant, MOYENS[op.corps.moyen], { motif: op.corps.motif });
        break;
      // La seule recette du point : l'argent des transactions est celui des clients.
      case "mobile.commission":
        await ecrire("commission", `Commission ${MOYENS[op.corps.reseau]}`, op.corps.montant, MOYENS[op.corps.reseau]);
        break;
      case "fiche.encaissee": {
        const { client, montant, libelle, paiement } = op.corps;
        if (paiement.genre === "credit") await ecrire("credit", libelle, montant, `À crédit, ${client!.nom}`, { client });
        else await ecrire("vente", libelle, montant, MOYENS[paiement.moyen], { client });
        break;
      }
      case "credit.repris":
        await ecrire("credit", `Solde antérieur de ${op.corps.client.nom}`, op.corps.montant, "Repris à l’ouverture", {
          client: op.corps.client,
        });
        break;
      case "credit.regle":
        await ecrire("reglement", `Payé par ${op.corps.client.nom}`, op.corps.montant, MOYENS[op.corps.moyen], { client: op.corps.client });
        break;
    }
  }

  private async reconstruire() {
    for (const table of DEDUITES) await this.base.ecrire(`DELETE FROM ${table}`);
    for (const l of await this.base.lire<LigneOperation>(`SELECT * FROM operation WHERE refus IS NULL ORDER BY id`)) {
      // Une version plus récente a pu envoyer un type encore inconnu ici : il reste au journal, pour après la mise à jour.
      const lue = schemaOperation.safeParse({ id: l.id, type: l.type, corps: JSON.parse(l.corps), faiteLe: l.faite_le });
      if (lue.success) await this.appliquer(lue.data);
    }
  }

  private async compterAttente() {
    return (await this.base.lire<{ n: number }>(`SELECT count(*) AS n FROM operation WHERE rang IS NULL AND refus IS NULL`))[0]!.n;
  }

  enAttente() {
    return this.transaction(() => this.compterAttente());
  }

  preparerEnvoi(max: number): Promise<Envoi> {
    /** Le serveur refuse un envoi de plus de 2 Mo : des photos partent alors en plusieurs fois. */
    let poids = 0;
    const tient = ({ corps }: LigneOperation, i: number) => (poids += corps.length) <= 1_000_000 || i === 0;
    return this.transaction(async () => ({
      appareil: { id: (await this.meta("appareil"))!, nom: (await this.meta("nom_appareil")) ?? "Appareil" },
      depuis: Number((await this.meta("rang")) ?? 0),
      tour: await this.meta("tour"),
      operations: (
        await this.base.lire<LigneOperation>(`SELECT * FROM operation WHERE rang IS NULL AND refus IS NULL ORDER BY id LIMIT ?`, [max])
      )
        .filter(tient)
        .map(lireOperation),
    }));
  }

  /** Qui tient cet appareil : son nom signe chaque opération. */
  nommer(appareil: string, auteur: string) {
    return this.transaction(async () => {
      await this.ecrireMeta("nom_appareil", appareil);
      await this.ecrireMeta("auteur", auteur);
    });
  }

  integrer(r: Reponse) {
    return this.transaction(async () => {
      let refaire = r.refusees.length > 0;
      for (const { id, rang, faiteLe } of r.recues) {
        const avant = (await this.base.lire<{ faite_le: number }>(`SELECT faite_le FROM operation WHERE id = ?`, [id]))[0];
        if (avant && avant.faite_le !== faiteLe) refaire = true;
        await this.base.ecrire(`UPDATE operation SET rang = ?, faite_le = ? WHERE id = ?`, [rang, faiteLe, id]);
      }
      for (const { id, raison } of r.refusees) await this.base.ecrire(`UPDATE operation SET refus = ? WHERE id = ?`, [raison, id]);
      for (const op of r.operations) if (await this.recevoir(op)) await this.appliquer(op);
      if (refaire) await this.reconstruire();
      await this.base.ecrire(`DELETE FROM part`);
      for (const p of r.parts) await this.base.ecrire(`INSERT INTO part VALUES (?, ?)`, [p.articleId, p.quantite]);
      await this.ecrireMeta("rang", String(r.rang));
      // Peut remettre le rang à zéro : à faire après.
      await this.ranger(r.entreprise);
      await this.ecrireMeta("tour", r.tour);
      await this.ecrireMeta("caisse", String(r.caisse));
      await this.ecrireMeta("synchro", String(Date.now()));
      await this.ecrireMeta("appareils", JSON.stringify(r.appareils));
    });
  }

  private async recevoir(op: OperationRecue): Promise<boolean> {
    if ((await this.base.lire(`SELECT 1 FROM operation WHERE id = ?`, [op.id])).length > 0) return false;
    await this.base.ecrire(`INSERT INTO operation VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`, [
      op.id,
      op.type,
      JSON.stringify(op.corps),
      op.faiteLe,
      op.appareilId,
      op.rang,
      op.auteur,
    ]);
    return true;
  }

  private async articles(lots?: readonly Lot[]): Promise<Article[]> {
    const lignes = await this.base.lire<{
      id: string;
      nom: string;
      prix: number;
      modeleId: string | null;
      variante: string | null;
      quantite: number;
      suivi: number;
      part: number | null;
    }>(
      `SELECT a.id, a.nom, a.prix, a.modele_id AS modeleId, a.variante, coalesce(s.quantite, 0) AS quantite, coalesce(s.suivi, 0) AS suivi, p.quantite AS part
       FROM article a LEFT JOIN stock s ON s.article_id = a.id LEFT JOIN part p ON p.article_id = a.id
       WHERE a.retire = 0 ORDER BY a.nom COLLATE NOCASE`,
    );
    // La part donnée par le serveur ne connaît pas encore ce qui attend ici.
    const attente = new Map<string, number>();
    for (const l of await this.base.lire<LigneOperation>(`SELECT * FROM operation WHERE rang IS NULL AND refus IS NULL`)) {
      for (const e of effetsStock(lireOperation(l))) attente.set(e.articleId, (attente.get(e.articleId) ?? 0) + e.ecart);
    }
    const { details, couts } = await lireDetails(this.base);
    const jour = jourDe(Date.now());
    const perimes = new Map<string, number>();
    for (const l of lots ?? (await lireLots(this.base)))
      if (niveauPeremption(l.peremption, jour) === "perime") perimes.set(l.articleId, (perimes.get(l.articleId) ?? 0) + l.reste);
    return lignes.map((l) => ({
      id: l.id,
      nom: l.nom,
      prix: l.prix,
      modeleId: l.modeleId,
      variante: l.variante,
      suivi: l.suivi === 1,
      stock: l.quantite,
      disponible: Math.max(0, (l.part ?? 0) + (attente.get(l.id) ?? 0) - (perimes.get(l.id) ?? 0)),
      perime: perimes.get(l.id) ?? 0,
      detail: details.get(l.id) ?? null,
      cout: couts.get(l.id) ?? null,
    }));
  }

  private async clients(): Promise<Client[]> {
    const mouvements = await this.base.lire<{ id: string; montant: number; le: number }>(
      `SELECT client_id AS id, CASE genre WHEN 'credit' THEN montant ELSE -montant END AS montant, le
       FROM ecriture WHERE genre IN ('credit', 'reglement') ORDER BY le, id`,
    );
    const dettes = new Map<string, { du: number; depuis: number }>();
    for (const m of mouvements) {
      const d = dettes.get(m.id);
      // Une dette soldée puis reprise repart de la nouvelle date.
      dettes.set(m.id, { du: (d?.du ?? 0) + m.montant, depuis: d && d.du > 0 ? d.depuis : m.le });
    }
    const fiches = await this.base.lire<{ id: string; nom: string; telephone: string | null; retire: number }>(
      `SELECT id, nom, telephone, retire FROM client ORDER BY nom COLLATE NOCASE, id`,
    );
    return (
      fiches
        .map(({ retire, ...f }) => {
          const d = dettes.get(f.id);
          return { ...f, retire, du: Math.max(0, d?.du ?? 0), depuis: d && d.du > 0 ? d.depuis : null };
        })
        // Un client retiré reste visible tant qu'il doit de l'argent.
        .filter((c) => c.retire === 0 || c.du > 0)
        .map(({ retire: _, ...c }) => c)
    );
  }

  private async lireJournal({ debut, fin, clientId, personneId, ici }: FiltreJournal): Promise<Ecriture[]> {
    const conditions: string[] = [];
    const params: Valeur[] = [];
    const si = (sql: string, valeur: Valeur | undefined) => {
      if (valeur === undefined) return;
      conditions.push(sql);
      params.push(valeur);
    };
    si("e.le >= ?", debut);
    si("e.le < ?", fin);
    si("e.client_id = ?", clientId);
    si("e.personne_id = ?", personneId);
    si("o.appareil_id = ?", ici ? (await this.meta("appareil"))! : undefined);
    const lignes = await this.base.lire<Omit<Ecriture, "attente"> & { attente: number }>(
      `SELECT e.id, e.genre, e.libelle, e.montant, e.moyen, e.le, e.motif, e.client, e.client_id AS clientId,
              e.personne_id AS personneId, o.auteur, o.rang IS NULL AS attente
       FROM ecriture e JOIN operation o ON o.id = e.id
       ${conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : ""} ORDER BY e.le DESC, e.id DESC`,
      params,
    );
    return lignes.map((e) => ({ ...e, attente: e.attente === 1 }));
  }

  /** Les écritures d'une période, d'un client ou d'une personne, de la plus récente à la plus ancienne. */
  journal(filtre: FiltreJournal): Promise<Ecriture[]> {
    return this.transaction(() => this.lireJournal(filtre));
  }

  /** Les transactions mobile money d'une période, annulées comprises. */
  transactions(filtre: FiltreTransactions) {
    return this.transaction(() => lireTransactions(this.base, filtre));
  }

  /** Qui a fait quoi : les dernières opérations connues de cet appareil. */
  activites(limite = 300) {
    return this.transaction(() =>
      this.base.lire<{ id: string; type: TypeOperation; le: number; auteur: string | null; detail: string | null }>(
        `SELECT id, type, faite_le AS le, auteur, coalesce(json_extract(corps, '$.registre'), json_extract(corps, '$.numero'),
           json_extract(corps, '$.motif'), json_extract(corps, '$.nom')) AS detail
         FROM operation WHERE refus IS NULL ORDER BY faite_le DESC, id DESC LIMIT ?`,
        [limite],
      ),
    );
  }

  /** L'avance encore due par une personne, et ce qui a été retenu sur son salaire depuis `debut`. */
  avance(personneId: string, debut: number) {
    return this.transaction(() => lireAvance(this.base, personneId, debut));
  }

  /** Toutes les écritures comptables, de la plus ancienne à la plus récente. */
  comptabilite() {
    return this.transaction(() => lireComptabilite(this.base));
  }

  etat(debutJour: number): Promise<Etat> {
    return this.transaction(async () => {
      const entreprise = await this.entreprise();
      // Un vendeur ne voit que ce que son appareil a encaissé.
      const ecritures = await this.lireJournal({ debut: debutJour, ici: entreprise?.role === "vendeur" });
      const { encaisse, depense } = bilan(ecritures);
      const lots = entreprise && avecLots(entreprise) ? await lireLots(this.base) : [];
      const ici = (await this.meta("appareil"))!;
      return {
        entreprise,
        articles: await this.articles(lots),
        jour: { encaisse, depense, ecritures },
        clients: await this.clients(),
        bureau: entreprise && avecDemandes(entreprise) ? await lireBureau(this.base, debutDuMois(debutJour)) : null,
        rh: entreprise && avecDemandes(entreprise) ? await lireRh(this.base, jourDe(debutJour)) : null,
        paie: entreprise && avecDemandes(entreprise) ? await lirePaie(this.base) : null,
        pieces: entreprise && avecFactures(entreprise) ? await lirePieces(this.base) : [],
        fiches: entreprise && avecFiches(entreprise) ? await lireFiches(this.base, quiEst(entreprise)) : [],
        conversations: entreprise && avecDemandes(entreprise) ? await lireConversations(this.base, quiEst(entreprise)) : [],
        restaurant: entreprise && aRestaurant(entreprise) ? await lireRestaurant(this.base, jourDe(debutJour), debutJour) : null,
        mobile:
          entreprise && avecMobile(entreprise)
            ? await lireMobile(this.base, debutJour, voitTout(entreprise.role) ? undefined : { nom: await this.meta("auteur") })
            : null,
        lots,
        depots: await lireDepots(this.base),
        caisse: await lireCaisse(this.base, ici),
        revients: await lireRevients(this.base),
        attente: await this.compterAttente(),
        refus: await this.base.lire<{ id: string; raison: string }>(`SELECT id, refus AS raison FROM operation WHERE refus IS NOT NULL`),
        derniereSynchro: Number(await this.meta("synchro")) || null,
        appareilId: ici,
        appareils: JSON.parse((await this.meta("appareils")) ?? "[]") as Reponse["appareils"],
      };
    });
  }
}

export interface FiltreJournal {
  debut?: number;
  fin?: number;
  clientId?: string;
  personneId?: string;
  /** Seulement ce que cet appareil a noté. */
  ici?: boolean;
}

export class StockInsuffisant extends Error {
  override name = "StockInsuffisant";
  constructor(nom: string, disponible: number, stock: number) {
    super(
      stock > disponible
        ? `${nom} : ${disponible > 0 ? `cette caisse peut encore en vendre ${disponible}` : "cette caisse a fini sa part"}. Le reste est gardé pour une autre caisse.`
        : `${nom} : il en reste ${disponible}.`,
    );
  }
}
