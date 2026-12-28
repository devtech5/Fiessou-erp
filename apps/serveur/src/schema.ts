import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  customType,
} from "drizzle-orm/pg-core";

import type { Acces, Achat, Commune, Depassement, Duree, Horaires, Metier, Offre, Paiement, Rubrique, Service, StatutCommande, StatutDevis, Taille, TypeEvenement, Ville } from "@fiessou/noyau";

const quand = (nom: string) => timestamp(nom, { withTimezone: true });
const cree = () => quand("cree_le").notNull().defaultNow();
const modifie = () => quand("modifie_le").notNull().defaultNow();

/* Comptes : les noms de propriétés sont ceux qu'attend Better Auth. */
export const user = pgTable("utilisateur", {
  id: text().primaryKey(),
  name: text("nom").notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verifie").notNull().default(false),
  image: text(),
  phoneNumber: text("telephone").unique(),
  phoneNumberVerified: boolean("telephone_verifie").notNull().default(false),
  /** Double facteur en place et codes de secours gardés : le compte est vert. */
  protegeLe: quand("protege_le"),
  /** Les codes de secours en service. Un nouveau lot remplace l'ancien d'un coup. */
  lotSecours: uuid("lot_secours"),
  createdAt: cree(),
  updatedAt: modifie(),
});

export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    token: text("jeton").notNull().unique(),
    userId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: quand("expire_le").notNull(),
    ipAddress: text("adresse_ip"),
    userAgent: text("navigateur"),
    appareilId: uuid("appareil_id"),
    /** Le double facteur est prouvé, ou l'appareil est déjà connu. */
    prouvee: boolean().notNull().default(false),
    /** Dernière preuve d'identité : un changement important en demande une récente. */
    prouveeLe: quand("prouvee_le"),
    /** Ouverte par un code e-mail, pour choisir un nouveau mot de passe et rien d'autre. */
    pourMotDePasse: boolean("pour_mot_de_passe").notNull().default(false),
    createdAt: cree(),
    updatedAt: modifie(),
  },
  (t) => [index().on(t.userId)],
);

export const account = pgTable(
  "identifiant",
  {
    id: text().primaryKey(),
    accountId: text("compte_id").notNull(),
    providerId: text("fournisseur").notNull(),
    userId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("jeton_acces"),
    refreshToken: text("jeton_renouvellement"),
    idToken: text("jeton_identite"),
    accessTokenExpiresAt: quand("jeton_acces_expire_le"),
    refreshTokenExpiresAt: quand("jeton_renouvellement_expire_le"),
    scope: text("portee"),
    password: text("mot_de_passe"),
    createdAt: cree(),
    updatedAt: modifie(),
  },
  (t) => [index().on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text().primaryKey(),
    identifier: text("cible").notNull(),
    value: text("valeur").notNull(),
    expiresAt: quand("expire_le").notNull(),
    createdAt: cree(),
    updatedAt: modifie(),
  },
  (t) => [index().on(t.identifier)],
);

/** Un navigateur ou un téléphone, reconnu par un jeton gardé dans un cookie que les pages ne lisent pas. */
export const appareilCompte = pgTable(
  "appareil_compte",
  {
    id: uuid().primaryKey(),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    empreinte: text().notNull(),
    nom: text().notNull(),
    /** Déclaré par son propriétaire, ou autorisé par le patron pour un employé. */
    deConfiance: boolean("de_confiance").notNull().default(false),
    bloqueLe: quand("bloque_le"),
    vuLe: quand("vu_le").notNull().defaultNow(),
    creeLe: cree(),
  },
  (t) => [uniqueIndex().on(t.utilisateurId, t.empreinte)],
);

/** Une clé d'accès : l'empreinte ou le visage, vérifié par l'appareil lui-même. */
export const cleAcces = pgTable(
  "cle_acces",
  {
    id: text().primaryKey(),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nom: text().notNull(),
    clePublique: text("cle_publique").notNull(),
    compteur: bigint({ mode: "number" }).notNull(),
    transports: jsonb().$type<string[]>().notNull(),
    creeLe: cree(),
  },
  (t) => [index().on(t.utilisateurId)],
);

/** L'application de codes. Le secret est chiffré : une copie de la base ne suffit pas. */
export const applicationCodes = pgTable("application_codes", {
  utilisateurId: text("utilisateur_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  secret: text().notNull(),
  confirmeeLe: quand("confirmee_le"),
  /** Un code de l'application ne sert qu'une fois. */
  dernierPas: integer("dernier_pas").notNull().default(0),
});

export const codeSecours = pgTable(
  "code_secours",
  {
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lot: uuid().notNull(),
    rang: integer().notNull(),
    empreinte: text().notNull(),
    utiliseLe: quand("utilise_le"),
  },
  (t) => [primaryKey({ columns: [t.lot, t.rang] }), index().on(t.utilisateurId)],
);

/** Ce qui est arrivé au compte, montré à son propriétaire. */
export const evenementCompte = pgTable(
  "evenement_compte",
  {
    id: uuid().primaryKey(),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text().$type<TypeEvenement>().notNull(),
    detail: text(),
    creeLe: cree(),
  },
  (t) => [index().on(t.utilisateurId, t.creeLe)],
);

/** Un changement qui attend, le temps que le vrai propriétaire puisse l'annuler. */
export const demandeCompte = pgTable(
  "demande_compte",
  {
    id: uuid().primaryKey(),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text().$type<"numero" | "perte">().notNull(),
    valeur: text(),
    disponibleLe: quand("disponible_le").notNull(),
    closeLe: quand("close_le"),
    creeLe: cree(),
  },
  // Une seule demande de chaque sorte à la fois.
  (t) => [uniqueIndex().on(t.utilisateurId, t.type).where(sql`${t.closeLe} is null`)],
);

/** Les essais ratés et les envois, comptés par cible. */
export const essai = pgTable("essai", {
  cle: text().primaryKey(),
  nombre: integer().notNull(),
  finLe: quand("fin_le").notNull(),
});

/* Fiessou : toute table métier porte l'entreprise, et toute requête filtre dessus. */
export const entreprise = pgTable("entreprise", {
  id: uuid().primaryKey(),
  nom: text().notNull(),
  metier: text().$type<Metier>().notNull(),
  taille: text().$type<Taille>().notNull(),
  depassement: text().$type<Depassement>().notNull().default("bloquer"),
  /** Une boutique qui fait aussi du mobile money. */
  guichet: boolean().notNull().default(false),
  telephone: text(),
  adresse: text(),
  slogan: text(),
  couleur: text(),
  accent: text(),
  /** Version du logo, dont l'image est dans sa propre table : elle ne part pas à chaque synchronisation. */
  logo: uuid(),
  /** Dernier rang attribué dans le journal. */
  dernierRang: integer("dernier_rang").notNull().default(0),
  creeLe: cree(),
});

export const logo = pgTable("logo", {
  entrepriseId: uuid("entreprise_id")
    .primaryKey()
    .references(() => entreprise.id),
  image: text().notNull(),
});

/** Les propriétaires. Les employés ont leur accès sur leur fiche, dans `affectation`. */
export const membre = pgTable(
  "membre",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id),
    creeLe: cree(),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.utilisateurId] }), index().on(t.utilisateurId)],
);

export const appareil = pgTable(
  "appareil",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    id: uuid().notNull(),
    nom: text().notNull(),
    /** Numéro de caisse imprimé sur les tickets. Jamais réattribué, même si l'appareil est retiré. */
    caisse: integer().notNull(),
    /** Dernière personne qui a synchronisé depuis cet appareil. */
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id),
    vuLe: quand("vu_le").notNull().defaultNow(),
    /** Dernière réponse envoyée à cet appareil. */
    tour: uuid().notNull(),
    retireLe: quand("retire_le"),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.id] }), uniqueIndex().on(t.entrepriseId, t.caisse)],
);

export const operation = pgTable(
  "operation",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    id: uuid().notNull(),
    rang: integer().notNull(),
    type: text().notNull(),
    corps: jsonb().notNull(),
    faiteLe: bigint("faite_le", { mode: "number" }).notNull(),
    appareilId: uuid("appareil_id").notNull(),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id),
    recueLe: quand("recue_le")
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.id] }), uniqueIndex().on(t.entrepriseId, t.rang)],
);

/** Somme des mouvements, tenue à jour dans la même transaction que le journal. */
export const stock = pgTable(
  "stock",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    articleId: uuid("article_id").notNull(),
    quantite: integer().notNull(),
    suivi: boolean().notNull(),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.articleId] })],
);

export const part = pgTable(
  "part",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    appareilId: uuid("appareil_id").notNull(),
    articleId: uuid("article_id").notNull(),
    /** Ce que le serveur a proposé dans sa dernière réponse. */
    proposee: integer().notNull(),
    /** Ce que l'appareil croit peut-être encore avoir, si la réponse s'est perdue. */
    tenue: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.appareilId, t.articleId] })],
);

/** Fiche unique d'une personne, commune à toutes les activités du compte propriétaire. */
export const personne = pgTable(
  "personne",
  {
    id: uuid().primaryKey(),
    compteId: text("compte_id")
      .notNull()
      .references(() => user.id),
    nom: text().notNull(),
    telephone: text(),
    /** La seule activité qui la paie. */
    payeePar: uuid("payee_par")
      .notNull()
      .references(() => entreprise.id),
    salaire: integer(),
    creeLe: cree(),
  },
  // Deux fiches du même compte ne partagent pas un numéro : c'est la même personne.
  (t) => [uniqueIndex().on(t.compteId, t.telephone), index().on(t.telephone)],
);

export const affectation = pgTable(
  "affectation",
  {
    personneId: uuid("personne_id")
      .notNull()
      .references(() => personne.id, { onDelete: "cascade" }),
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    poste: text().notNull(),
    service: text(),
    acces: text().$type<Acces>(),
  },
  (t) => [primaryKey({ columns: [t.personneId, t.entrepriseId] }), index().on(t.entrepriseId)],
);

/** Autorise d'avance un seul téléphone d'une personne, pendant 24 heures. */
export const invitation = pgTable("invitation", {
  empreinte: text().primaryKey(),
  personneId: uuid("personne_id")
    .notNull()
    .references(() => personne.id, { onDelete: "cascade" }),
  expireLe: quand("expire_le").notNull(),
  utiliseeLe: quand("utilisee_le"),
});

/** Du binaire. PGlite rend un Uint8Array là où PostgreSQL rend un Buffer. */
const octets = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => Buffer.from(v),
});

/**
 * Les fichiers joints. Ils sont dans la base, donc sauvegardés avec elle ; un
 * stockage à part ne se justifiera qu'au-delà de quelques dizaines de Go.
 */
export const fichier = pgTable(
  "fichier",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    id: uuid().notNull(),
    nom: text().notNull(),
    type: text().notNull(),
    taille: integer().notNull(),
    empreinte: text().notNull(),
    contenu: octets().notNull(),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id),
    creeLe: cree(),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.id] })],
);

/** Les prix, modifiables dans l'administration. Une seule ligne ; sans elle, l'offre de départ. */
export const offre = pgTable("offre", {
  id: text().primaryKey(),
  contenu: jsonb().$type<Offre>().notNull(),
  modifieLe: modifie(),
  parUtilisateur: text("par_utilisateur").references(() => user.id),
});

/** Un achat, payé ou non. Le montant est figé le jour de la commande. */
export const commande = pgTable(
  "commande",
  {
    id: uuid().primaryKey(),
    /** Ce que le client cite quand il paie : C-1001. */
    numero: integer().generatedAlwaysAsIdentity({ startWith: 1001 }).unique(),
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    compteId: text("compte_id")
      .notNull()
      .references(() => user.id),
    achat: jsonb().$type<Achat>().notNull(),
    paiement: text().$type<Paiement>().notNull(),
    montant: integer().notNull(),
    statut: text().$type<StatutCommande>().notNull().default("attente"),
    creeLe: cree(),
    payeeLe: quand("payee_le"),
    /** L'administrateur qui a reçu l'argent ; null si le paiement s'est confirmé tout seul. */
    valideePar: text("validee_par").references(() => user.id),
    code: text().unique(),
    activeeLe: quand("activee_le"),
  },
  (t) => [
    index().on(t.entrepriseId),
    index().on(t.statut),
    // Une seule commande en attente par activité : on ne paie pas deux fois la même chose.
    uniqueIndex("commande_en_attente").on(t.entrepriseId).where(sql`${t.statut} = 'attente'`),
  ],
);

/** Les périodes payées d'une activité. Elles se suivent sans trou, chacune avec sa formule. */
export const licence = pgTable(
  "licence",
  {
    id: uuid().primaryKey(),
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    commandeId: uuid("commande_id")
      .notNull()
      .unique()
      .references(() => commande.id),
    taille: text().$type<Taille>().notNull(),
    mois: integer().$type<Duree>().notNull(),
    inclus: integer().notNull(),
    plus: integer().notNull(),
    debut: quand("debut").notNull(),
    fin: quand("fin").notNull(),
  },
  (t) => [index().on(t.entrepriseId), index().on(t.fin)],
);

/** Un rappel de fin de licence ne part qu'une fois. */
export const rappelLicence = pgTable(
  "rappel_licence",
  {
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    fin: quand("fin").notNull(),
    seuil: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.entrepriseId, t.fin, t.seuil] })],
);

/** La page publique d'une entreprise dans l'annuaire. Son nom, son logo et ses couleurs viennent de l'entreprise. */
export const pageAnnuaire = pgTable(
  "page_annuaire",
  {
    entrepriseId: uuid("entreprise_id")
      .primaryKey()
      .references(() => entreprise.id),
    publiee: boolean().notNull(),
    rubrique: text().$type<Rubrique>().notNull(),
    ville: text().$type<Ville>().notNull(),
    commune: text().$type<Commune>(),
    presentation: text().notNull(),
    services: jsonb().$type<Service[]>().notNull(),
    telephone: text(),
    whatsapp: text(),
    email: text(),
    site: text(),
    adresse: text(),
    repere: text(),
    position: jsonb().$type<{ latitude: number; longitude: number }>(),
    horaires: jsonb().$type<Horaires>(),
    modifieLe: modifie(),
  },
  (t) => [index().on(t.publiee)],
);

/** Une demande de devis envoyée depuis l'annuaire. Le nom et le numéro du client restent sur son compte. */
export const demandeDevis = pgTable(
  "demande_devis",
  {
    id: uuid().primaryKey(),
    entrepriseId: uuid("entreprise_id")
      .notNull()
      .references(() => entreprise.id),
    utilisateurId: text("utilisateur_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    service: text(),
    besoin: text().notNull(),
    statut: text().$type<StatutDevis>().notNull().default("attente"),
    reponse: text().notNull().default(""),
    /** Qui a répondu, dans l'entreprise. */
    parUtilisateur: text("par_utilisateur").references(() => user.id, { onDelete: "set null" }),
    creeLe: cree(),
    reponduLe: quand("repondu_le"),
  },
  (t) => [index().on(t.entrepriseId, t.creeLe), index().on(t.utilisateurId, t.creeLe)],
);
