import { and, asc, eq, gt, inArray, isNull, like, max, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";

import {
  avecDemandes,
  CLE_DIRECTION,
  effetsStock,
  EXTENSIONS,
  nouvelId,
  partPour,
  schemaOperation,
  TAILLE_PAQUET,
  type Collegue,
  type Entreprise,
  type Operation,
  type OperationRecue,
  type Periode,
  type Reponse,
  type Qui,
  type TypeOperation,
  peutNoter,
  peutVoir,
  type schemaEnvoi,
} from "@fiessou/noyau";

import { devisEnAttente } from "./annuaire.ts";
import type { Base } from "./base.ts";
import { lireEquipe, quiNeVendPas, rolesDe, type Equipier, type Place } from "./droits.ts";
import { verifierFichier } from "./fichiers.ts";
import type { Licences } from "./licences.ts";
import { appareil, entreprise, operation, part, stock, user } from "./schema.ts";

const PAGE = 500;
type EnvoiRecu = z.infer<typeof schemaEnvoi>;
type Personne = { id: string } & Place;
type Transaction = Parameters<Parameters<Base["transaction"]>[0]>[0];

/** L'horloge d'un téléphone peut avancer : une opération n'est jamais datée du futur. */
const jamaisFutur = (op: Operation, maintenant: number): Operation => ({ ...op, faiteLe: Math.min(op.faiteLe, maintenant) });

export async function traiterEnvoi(
  base: Base,
  entrepriseId: string,
  qui: Personne,
  envoi: EnvoiRecu,
  licences: Licences,
  stockEntier = false,
): Promise<Reponse> {
  return base.transaction(async (tx) => {
    // Verrou : les envois d'une même entreprise passent l'un après l'autre.
    // Sans lui, un rang plus grand pourrait être visible avant un plus petit.
    const [e] = await tx.select().from(entreprise).where(eq(entreprise.id, entrepriseId)).for("update");
    if (!e) throw new Error("Entreprise introuvable");

    const equipe = await lireEquipe(tx, e.id);
    const periodes = await licences.periodesDe(tx, e.id);
    const { recues, refusees, nouvelles, dernierRang } = await enregistrer(tx, e.id, e.dernierRang, qui, equipe, envoi, (op) =>
      licences.refusOperation(periodes, op.faiteLe),
    );
    if (dernierRang !== e.dernierRang) await tx.update(entreprise).set({ dernierRang }).where(eq(entreprise.id, e.id));
    await mettreAJourStock(tx, e.id, nouvelles);
    const { parts, tour, caisse } = await repartir(tx, e.id, qui, envoi, nouvelles, stockEntier);

    const journal = await tx
      .select({ o: operation, auteur: user.name })
      .from(operation)
      .innerJoin(user, eq(user.id, operation.utilisateurId))
      .where(and(eq(operation.entrepriseId, e.id), gt(operation.rang, envoi.depuis)))
      .orderBy(asc(operation.rang))
      .limit(PAGE);
    const reste = journal.length === PAGE;

    return {
      recues,
      refusees,
      operations: journal
        .filter(({ o }) => o.appareilId !== envoi.appareil.id && peutVoir(versQui(qui), o))
        .map(
          ({ o, auteur }) =>
            ({
              id: o.id,
              type: o.type,
              corps: o.corps,
              faiteLe: o.faiteLe,
              rang: o.rang,
              appareilId: o.appareilId,
              auteur,
            }) as OperationRecue,
        ),
      rang: reste ? journal.at(-1)!.o.rang : dernierRang,
      reste,
      tour,
      caisse,
      parts,
      appareils: (
        await tx
          .select({ id: appareil.id, nom: appareil.nom, vuLe: appareil.vuLe, par: user.name })
          .from(appareil)
          .innerJoin(user, eq(user.id, appareil.utilisateurId))
          .where(and(eq(appareil.entrepriseId, e.id), isNull(appareil.retireLe)))
          .orderBy(asc(appareil.nom))
      ).map((a) => ({ ...a, vuLe: a.vuLe.getTime() })),
      entreprise: versEntreprise(e, qui, equipe, licences, periodes, (await devisEnAttente(tx, [e.id])).get(e.id)),
    };
  });
}

const versQui = (p: Place): Qui => ({ role: p.role, personneId: p.moi?.id ?? null });

export function versEntreprise(
  ligne: typeof entreprise.$inferSelect,
  { role, moi }: Place,
  equipe: Equipier[],
  licences: Licences,
  periodes: Periode[],
  devisEnAttente = 0,
): Entreprise {
  const e = licences.appliquer(ligne, periodes);
  return {
  id: e.id,
  nom: e.nom,
  metier: e.metier,
  taille: e.taille,
  depassement: e.depassement,
  guichet: e.guichet,
  telephone: e.telephone,
  adresse: e.adresse,
  marque: { slogan: e.slogan, couleur: e.couleur, accent: e.accent, logo: e.logo },
  role,
  moi,
  // Un vendeur ou un employé n'a pas besoin de la liste de ses collègues.
  equipe: role === "vendeur" || role === "employe" ? [] : equipe.map(({ ouvert: _, ...c }) => c),
  // Pour écrire à un collègue, son nom et son poste suffisent.
  annuaire: avecDemandes(e)
    ? [
        { cle: CLE_DIRECTION, nom: "La direction", poste: "Propriétaire de l’entreprise" },
        ...equipe.filter((c) => c.ouvert).map(({ id, nom, poste }) => ({ cle: id, nom, poste })),
      ]
    : [],
  licence: licences.pour(role, periodes),
  // Seulement à qui peut y répondre.
  ...(devisEnAttente > 0 && (role === "proprietaire" || role === "gerant" || role === "vendeur") && { devisEnAttente }),
  };
}

/** Ces opérations parlent d'une personne du personnel : son nom vient de sa fiche, jamais de l'appareil. */
const SUR_FICHE = new Set<TypeOperation>([
  "demande.faite",
  "conge.demande",
  "conge.solde",
  "presence.notee",
  "contrat.enregistre",
  "bulletin.etabli",
]);
/** Ce qui touche au salaire se fait à l'activité qui le paie. */
const AU_PAYEUR = new Set<TypeOperation>(["contrat.enregistre", "bulletin.etabli"]);

/**
 * Contrôle une opération avec tout le journal, sous le verrou de l'entreprise :
 * une seule décision et un seul paiement passent, même si deux personnes ont
 * agi hors ligne.
 */
async function verifier(tx: Transaction, entrepriseId: string, qui: Personne, equipe: Collegue[], op: Operation): Promise<string | null> {
  if (SUR_FICHE.has(op.type)) {
    const corps = op.corps as Partial<Record<"demandeur" | "personne", { id: string; nom: string }>> & { service?: string | null };
    const vise = (corps.demandeur ?? corps.personne)!;
    const fiche = equipe.find((p) => p.id === vise.id);
    if (!fiche) return "Cette personne ne fait plus partie du personnel";
    if (!fiche.payeeIci && (AU_PAYEUR.has(op.type) || (op.type === "demande.faite" && op.corps.genre === "avance")))
      return "Le salaire et les avances se voient avec l’activité qui paie cette personne";
    vise.nom = fiche.nom;
    if ("service" in corps) corps.service = fiche.service;
  }
  for (const x of EXTENSIONS) {
    if (!x.controler) continue;
    const suite = x.suite?.(op);
    const passees = suite
      ? await tx
          .select({
            id: operation.id,
            type: operation.type,
            corps: operation.corps,
            faiteLe: operation.faiteLe,
            recueLe: operation.recueLe,
          })
          .from(operation)
          .where(
            and(
              eq(operation.entrepriseId, entrepriseId),
              like(operation.type, `${suite.prefixe}%`),
              or(...suite.champs.map(([chemin, valeur]) => sql`${operation.corps} #>> ${`{${chemin.join(",")}}`}::text[] = ${valeur}`)),
            ),
          )
          .orderBy(asc(operation.rang))
      : [];
    const refus = x.controler(op, versQui(qui), passees);
    if (refus) return refus;
  }
  return verifierFichier(tx, entrepriseId, qui.id, op);
}

async function enregistrer(
  tx: Transaction,
  entrepriseId: string,
  rangInitial: number,
  qui: Personne,
  equipe: Collegue[],
  envoi: EnvoiRecu,
  refusLicence: (op: Operation) => string | null,
) {
  const recues: Reponse["recues"] = [];
  const refusees: Reponse["refusees"] = [];
  const nouvelles: Operation[] = [];
  let dernierRang = rangInitial;

  const ids = envoi.operations.map((o) => o.id);
  const dejaLa = new Map(
    ids.length === 0
      ? []
      : (
          await tx
            .select({ id: operation.id, rang: operation.rang, faiteLe: operation.faiteLe })
            .from(operation)
            .where(and(eq(operation.entrepriseId, entrepriseId), inArray(operation.id, ids)))
        ).map((o) => [o.id, o]),
  );

  const maintenant = Date.now();
  for (const brute of envoi.operations) {
    const connue = dejaLa.get(brute.id);
    if (connue) {
      recues.push(connue);
      continue;
    }
    const lue = schemaOperation.safeParse(brute);
    if (!lue.success) {
      refusees.push({ id: brute.id, raison: lue.error.issues[0]?.message ?? "Opération illisible" });
      continue;
    }
    if (!peutNoter(qui.role, lue.data.type)) {
      refusees.push({ id: brute.id, raison: "Votre accès ne permet pas de faire cela" });
      continue;
    }
    const op = jamaisFutur(lue.data, maintenant);
    const refus = refusLicence(op) ?? (await verifier(tx, entrepriseId, qui, equipe, op));
    if (refus) {
      refusees.push({ id: op.id, raison: refus });
      continue;
    }
    const recue = { id: op.id, rang: ++dernierRang, faiteLe: op.faiteLe };
    await tx
      .insert(operation)
      .values({ ...recue, entrepriseId, type: op.type, corps: op.corps, appareilId: envoi.appareil.id, utilisateurId: qui.id });
    dejaLa.set(op.id, recue);
    recues.push(recue);
    nouvelles.push(op);
  }
  return { recues, refusees, nouvelles, dernierRang };
}

async function mettreAJourStock(tx: Transaction, entrepriseId: string, operations: Operation[]) {
  for (const e of operations.flatMap(effetsStock)) {
    await tx
      .insert(stock)
      .values({ entrepriseId, articleId: e.articleId, quantite: e.ecart, suivi: e.suivi })
      .onConflictDoUpdate({
        target: [stock.entrepriseId, stock.articleId],
        set: { quantite: sql`${stock.quantite} + excluded.quantite`, suivi: sql`${stock.suivi} OR excluded.suivi` },
      });
  }
}

/**
 * Donne à l'appareil sa part de chaque article.
 *
 * Une réponse peut se perdre en route. Tant que l'appareil n'a pas confirmé
 * l'avoir reçue, on réserve la plus grande des deux parts possibles :
 * l'ancienne ou la nouvelle. Sinon, un article compterait dans deux caisses.
 */
async function repartir(
  tx: Transaction,
  entrepriseId: string,
  { id: utilisateurId, role }: Personne,
  envoi: EnvoiRecu,
  nouvelles: Operation[],
  stockEntier: boolean,
) {
  const moi = and(eq(appareil.entrepriseId, entrepriseId), eq(appareil.id, envoi.appareil.id));
  const [avant] = await tx.select().from(appareil).where(moi);
  // Un paquet plein peut laisser des ventes en attente : la confirmation compte au paquet suivant.
  const confirme = avant?.tour === envoi.tour && envoi.operations.length < TAILLE_PAQUET;
  const tour = nouvelId();
  const caisse =
    avant?.caisse ??
    1 +
      ((
        await tx
          .select({ n: max(appareil.caisse) })
          .from(appareil)
          .where(eq(appareil.entrepriseId, entrepriseId))
      )[0]?.n ?? 0);
  await tx
    .insert(appareil)
    .values({ entrepriseId, id: envoi.appareil.id, nom: envoi.appareil.nom, caisse, tour, utilisateurId })
    .onConflictDoUpdate({
      target: [appareil.entrepriseId, appareil.id],
      set: { nom: envoi.appareil.nom, tour, utilisateurId, vuLe: new Date(), retireLe: null },
    });

  // Un employé ou un gardien ne vend pas : son appareil ne doit retenir aucun article.
  if (!peutNoter(role, "vente")) {
    await tx.delete(part).where(and(eq(part.entrepriseId, entrepriseId), eq(part.appareilId, envoi.appareil.id)));
    return { tour, caisse, parts: [] };
  }

  const ecarts = new Map<string, number>();
  for (const e of nouvelles.flatMap(effetsStock)) ecarts.set(e.articleId, (ecarts.get(e.articleId) ?? 0) + e.ecart);

  const suivis = await tx
    .select()
    .from(stock)
    .where(and(eq(stock.entrepriseId, entrepriseId), eq(stock.suivi, true)));
  const toutes = await tx.select().from(part).where(eq(part.entrepriseId, entrepriseId));
  const sansVente = await quiNeVendPas(tx, entrepriseId);
  const autresAppareils = (
    await tx
      .select({ id: appareil.id, utilisateurId: appareil.utilisateurId })
      .from(appareil)
      .where(and(eq(appareil.entrepriseId, entrepriseId), ne(appareil.id, envoi.appareil.id), isNull(appareil.retireLe)))
  )
    .filter((a) => !sansVente.has(a.utilisateurId))
    .map((a) => a.id);
  const parCle = new Map(toutes.map((p) => [`${p.appareilId} ${p.articleId}`, p]));

  const lignes = suivis.map((s) => {
    const ancienne = parCle.get(`${envoi.appareil.id} ${s.articleId}`);
    const crue = !ancienne ? 0 : confirme ? ancienne.proposee : Math.max(ancienne.proposee, ancienne.tenue);
    const autres = autresAppareils.map((id) => {
      const p = parCle.get(`${id} ${s.articleId}`);
      return p ? Math.max(p.proposee, p.tenue) : 0;
    });
    return {
      entrepriseId,
      appareilId: envoi.appareil.id,
      articleId: s.articleId,
      proposee: partPour(s.quantite, stockEntier ? [] : autres),
      tenue: Math.max(0, crue + (ecarts.get(s.articleId) ?? 0)),
    };
  });
  const changees = lignes.filter((l) => {
    const p = parCle.get(`${l.appareilId} ${l.articleId}`);
    return !p || p.proposee !== l.proposee || p.tenue !== l.tenue;
  });
  for (let i = 0; i < changees.length; i += PAGE) {
    await tx
      .insert(part)
      .values(changees.slice(i, i + PAGE))
      .onConflictDoUpdate({
        target: [part.entrepriseId, part.appareilId, part.articleId],
        set: { proposee: sql`excluded.proposee`, tenue: sql`excluded.tenue` },
      });
  }
  return { tour, caisse, parts: lignes.map((l) => ({ articleId: l.articleId, quantite: l.proposee })) };
}

/** Libère les parts d'un appareil perdu ou déconnecté. Ses ventes resteront acceptées s'il revient. */
export async function retirerAppareil(base: Base, entrepriseId: string, id: string, seulementDe?: string) {
  await base.transaction(async (tx) => {
    await tx.select().from(entreprise).where(eq(entreprise.id, entrepriseId)).for("update");
    const [retire] = await tx
      .update(appareil)
      .set({ retireLe: new Date() })
      .where(
        and(
          eq(appareil.entrepriseId, entrepriseId),
          eq(appareil.id, id),
          seulementDe ? eq(appareil.utilisateurId, seulementDe) : undefined,
        ),
      )
      .returning({ id: appareil.id });
    if (retire) await tx.delete(part).where(and(eq(part.entrepriseId, entrepriseId), eq(part.appareilId, id)));
  });
}

/** Après un accès retiré : le stock réservé à cette personne revient aux autres caisses. */
export async function libererAppareils(base: Base, entrepriseId: string) {
  const actifs = await base
    .select({ id: appareil.id, utilisateurId: appareil.utilisateurId })
    .from(appareil)
    .where(and(eq(appareil.entrepriseId, entrepriseId), isNull(appareil.retireLe)));
  for (const a of actifs) if (!(await rolesDe(base, a.utilisateurId)).has(entrepriseId)) await retirerAppareil(base, entrepriseId, a.id);
}
