import { randomInt } from "node:crypto";

import { and, asc, count, desc, eq, inArray, isNotNull, ne, or, isNull, sql } from "drizzle-orm";

import {
  aVerifier,
  composerCode,
  ecrireCodeLicence,
  formaterF,
  lireLicence,
  nomAchat,
  nouvelId,
  OFFRE_DE_DEPART,
  plusGrande,
  prixAcces,
  prixChangement,
  prixLicence,
  prolonger,
  RAPPELS,
  refusAcces,
  SIGNES,
  SIGNES_AU_HASARD,
  type Achat,
  type Administration,
  type Commande,
  type Entreprise,
  type LicenceActivite,
  type MaLicence,
  type NouvelleCommande,
  type Offre,
  type Periode,
  type Role,
} from "@fiessou/noyau";

import type { Base } from "./base.ts";
import type { Messager } from "./messager.ts";
import { affectation, commande, entreprise, licence, membre, offre, personne, rappelLicence, user } from "./schema.ts";
import { oublierEssais, prendreEssai } from "./securite/essais.ts";
import { refus, sansEmail, type Utilisateur } from "./securite/gardien.ts";

type Transaction = Parameters<Parameters<Base["transaction"]>[0]>[0];
type Lecteur = Pick<Base, "select">;
type Ligne = typeof commande.$inferSelect;

const JOUR = 86_400_000;
/** Des ventes faites hors ligne avant la fin sont encore reçues pendant ce délai. */
const RETARD_ACCEPTE = 30 * JOUR;

const versCommande = (c: Ligne): Commande => ({
  id: c.id,
  reference: `C-${c.numero}`,
  achat: c.achat,
  paiement: c.paiement,
  montant: c.montant,
  statut: c.statut,
  creeLe: c.creeLe.getTime(),
  payeeLe: c.payeeLe?.getTime() ?? null,
  code: c.code,
  activeeLe: c.activeeLe?.getTime() ?? null,
});

const jourLisible = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Les licences : ce qui est acheté, payé, activé. Le serveur est seul à
 * décider ; un code n'est qu'un bon à échanger, une fois, dans le compte qui
 * l'a acheté. `exemple` : tout est ouvert, sans licence.
 */
export function creerLicences({ base, messager, exemple, essai }: { base: Base; messager: Messager; exemple: boolean; essai: boolean }) {
  const lireOffre = async (l: Lecteur = base): Promise<Offre> =>
    (await l.select().from(offre).where(eq(offre.id, "actuelle")))[0]?.contenu ?? OFFRE_DE_DEPART;

  async function lirePeriodes(l: Lecteur, ids: string[]): Promise<Map<string, (Periode & { id: string })[]>> {
    const parActivite = new Map<string, (Periode & { id: string })[]>(ids.map((id) => [id, []]));
    if (ids.length === 0) return parActivite;
    const lignes = await l.select().from(licence).where(inArray(licence.entrepriseId, ids)).orderBy(asc(licence.debut));
    for (const { id, entrepriseId, taille, mois, inclus, plus, debut, fin } of lignes)
      parActivite.get(entrepriseId)!.push({ id, taille, mois, inclus, plus, debut: debut.getTime(), fin: fin.getTime() });
    return parActivite;
  }
  const periodesDe = async (l: Lecteur, id: string) => (await lirePeriodes(l, [id])).get(id)!;

  /** La formule vient de la licence, dès qu'il y en a une. */
  function appliquer<E extends Pick<Entreprise, "taille">>(e: E, periodes: Periode[]): E {
    return exemple || periodes.length === 0 ? e : { ...e, taille: lireLicence(periodes, Date.now()).periode!.taille };
  }
  function pour(role: Role, periodes: Periode[]): LicenceActivite | undefined {
    if (exemple) return undefined;
    const { jusqua, fin } = lireLicence(periodes, Date.now());
    return role === "proprietaire" ? { jusqua, fin } : { jusqua };
  }

  /** Une opération faite avant la fin est reçue, même en retard. Après la fin, elle est refusée. */
  function refusOperation(periodes: Periode[], faiteLe: number): string | null {
    if (exemple) return null;
    const maintenant = Date.now();
    const { etat, jusqua } = lireLicence(periodes, maintenant);
    if (etat === "active" || etat === "grace") return null;
    if (jusqua !== null && faiteLe < jusqua && maintenant < jusqua + RETARD_ACCEPTE) return null;
    return jusqua === null ? "Cette activité n’a pas encore de licence" : "La licence de cette activité est terminée";
  }

  /** Le propriétaire et chaque personne qui a un accès. Un propriétaire qui a aussi sa fiche compte une fois. */
  async function compterUtilisateurs(l: Lecteur, entrepriseId: string, sauf?: string): Promise<number> {
    const [patrons] = await l.select({ n: count() }).from(membre).where(eq(membre.entrepriseId, entrepriseId));
    const [employes] = await l
      .select({ n: sql<number>`count(distinct ${personne.id})::int` })
      .from(affectation)
      .innerJoin(personne, eq(personne.id, affectation.personneId))
      .leftJoin(user, eq(user.phoneNumber, personne.telephone))
      .leftJoin(membre, and(eq(membre.utilisateurId, user.id), eq(membre.entrepriseId, entrepriseId)))
      .where(
        and(
          eq(affectation.entrepriseId, entrepriseId),
          isNotNull(affectation.acces),
          isNull(membre.utilisateurId),
          sauf ? ne(personne.id, sauf) : undefined,
        ),
      );
    return patrons!.n + employes!.n;
  }

  /** À appeler avant de donner un accès, dans la même transaction. */
  async function refusNouvelAcces(tx: Transaction, entrepriseId: string, personneId: string): Promise<string | null> {
    if (exemple) return null;
    // Verrou : deux accès donnés au même instant ne dépassent pas la limite ensemble.
    const [e] = await tx.select().from(entreprise).where(eq(entreprise.id, entrepriseId)).for("update");
    const { periode } = lireLicence(await periodesDe(tx, entrepriseId), Date.now());
    const places = periode ? periode.inclus + periode.plus : (await lireOffre(tx)).formules[e!.taille].inclus;
    if ((await compterUtilisateurs(tx, entrepriseId, personneId)) < places) return null;
    return `${e!.nom} a déjà ses ${places} utilisateurs. Ajoutez des utilisateurs dans Licence, ou retirez un accès.`;
  }

  const commandesDe = async (entrepriseId: string) =>
    (await base.select().from(commande).where(eq(commande.entrepriseId, entrepriseId)).orderBy(desc(commande.numero)).limit(50)).map(versCommande);

  const lire = async (entrepriseId: string): Promise<MaLicence> => ({
    offre: await lireOffre(),
    periodes: (await periodesDe(base, entrepriseId)).map(({ id: _, ...p }) => p),
    utilisateurs: await compterUtilisateurs(base, entrepriseId),
    commandes: await commandesDe(entrepriseId),
    essai,
  });

  async function chiffrer(tx: Transaction, entrepriseId: string, achat: Achat): Promise<number> {
    const maintenant = Date.now();
    const o = await lireOffre(tx);
    const periodes = await periodesDe(tx, entrepriseId);
    if (achat.genre === "licence") {
      const trop = refusAcces(o, achat.taille, achat.plus);
      if (trop) throw refus(400, trop);
      const places = o.formules[achat.taille].inclus + achat.plus;
      const pris = await compterUtilisateurs(tx, entrepriseId);
      if (pris > places) throw refus(400, `Vous êtes ${pris} à utiliser Fiessou, pour ${places} places. Ajoutez des utilisateurs, ou retirez d’abord un accès.`);
      return prixLicence(o, achat.taille, achat.mois, achat.plus);
    }
    const { etat, periode } = lireLicence(periodes, maintenant);
    if (etat !== "active" || !periode) throw refus(400, "Prolongez d’abord votre licence.");
    if (achat.genre === "formule") {
      if (!plusGrande(achat.taille, periode.taille)) throw refus(400, "Pour une formule plus petite, choisissez-la à la prochaine prolongation.");
      return prixChangement(o, periodes, achat.taille, maintenant);
    }
    for (const p of periodes) {
      const trop = p.fin > maintenant && refusAcces({ ...o, formules: { ...o.formules, [p.taille]: { ...o.formules[p.taille], inclus: p.inclus } } }, p.taille, p.plus + achat.nombre);
      if (trop) throw refus(400, trop);
    }
    return prixAcces(o, periodes, achat.nombre, maintenant);
  }

  async function commander(u: Utilisateur, entrepriseId: string, { id, achat, paiement, montant }: NouvelleCommande & { achat: Achat }) {
    if (!aVerifier(paiement) && !essai) throw refus(400, "Le paiement par mobile money ouvrira bientôt. Choisissez les espèces ou le virement.");
    const neuve = await base.transaction(async (tx) => {
      const [e] = await tx.select().from(entreprise).where(eq(entreprise.id, entrepriseId)).for("update");
      const [deja] = await tx
        .select()
        .from(commande)
        .where(and(eq(commande.entrepriseId, entrepriseId), or(eq(commande.id, id), eq(commande.statut, "attente"))));
      // Un double appui, ou une réponse perdue en route : la même commande.
      if (deja?.id === id) return null;
      if (deja) throw refus(409, `La commande C-${deja.numero} attend déjà son paiement. Payez-la ou annulez-la.`);
      const juste = await chiffrer(tx, entrepriseId, achat);
      if (juste !== montant) throw refus(409, `Le prix est maintenant de ${formaterF(juste)}. Vérifiez votre achat.`, "PRIX_CHANGE");
      const [c] = await tx.insert(commande).values({ id, entrepriseId, compteId: u.id, achat, paiement, montant }).returning();
      return { numero: c!.numero, nom: e!.nom };
    });
    if (neuve && aVerifier(paiement))
      await ecrireAuClient(
        u.id,
        "Commande enregistrée",
        `${neuve.nom} : ${nomAchat(achat)}, ${formaterF(montant)}. Citez la référence C-${neuve.numero} avec votre paiement.`,
      );
  }

  async function ecrireAuClient(compteId: string, objet: string, texte: string) {
    const [u] = await base.select().from(user).where(eq(user.id, compteId));
    if (u && !sansEmail(u.email)) await messager.email(u.email, objet, texte).catch(console.error);
  }

  const codeNeuf = () => Array.from({ length: SIGNES_AU_HASARD }, () => SIGNES[randomInt(SIGNES.length)]).join("");

  /** L'argent est arrivé. Une licence donne un code ; le reste s'applique tout de suite. */
  async function encaisser(id: string, valideePar: string | null) {
    const fait = await base.transaction(async (tx) => {
      const [vue] = await tx.select().from(commande).where(eq(commande.id, id));
      if (!vue) throw refus(404, "Commande introuvable");
      const [e] = await tx.select().from(entreprise).where(eq(entreprise.id, vue.entrepriseId)).for("update");
      const [c] = await tx.select().from(commande).where(eq(commande.id, id)).for("update");
      // Un opérateur de paiement répète souvent sa réponse.
      if (c!.statut === "payee") return null;
      if (c!.statut === "annulee") throw refus(409, "Cette commande a été annulée.");
      const { achat } = c!;
      const code = achat.genre === "licence" ? composerCode(e!.metier, achat.taille, achat.mois, codeNeuf()) : null;
      const maintenant = new Date();
      if (achat.genre !== "licence") await etendre(tx, c!.entrepriseId, achat);
      await tx
        .update(commande)
        .set({ statut: "payee", payeeLe: maintenant, valideePar, code, activeeLe: code ? null : maintenant })
        .where(eq(commande.id, id));
      return { ...c!, code, nom: e!.nom };
    });
    if (!fait) return;
    const recu = `Nous avons bien reçu ${formaterF(fait.montant)} pour ${fait.nom} (${nomAchat(fait.achat)}, commande C-${fait.numero}).`;
    await ecrireAuClient(
      fait.compteId,
      fait.code ? "Votre code de licence Fiessou" : "Paiement reçu",
      fait.code
        ? `${recu} Votre code : ${ecrireCodeLicence(fait.code)}. Il ne marche que dans votre compte. Fiessou ne vous le demandera jamais par téléphone.`
        : `${recu} C’est déjà en place.`,
    );
  }

  async function etendre(tx: Transaction, entrepriseId: string, achat: Exclude<Achat, { genre: "licence" }>) {
    const maintenant = Date.now();
    const enCours = (await periodesDe(tx, entrepriseId)).filter((p) => p.fin > maintenant);
    if (enCours.length === 0) throw refus(409, "La licence est terminée entre-temps : annulez cette commande et remboursez le client.");
    const o = await lireOffre(tx);
    for (const p of enCours) {
      if (achat.genre === "acces") await tx.update(licence).set({ plus: p.plus + achat.nombre }).where(eq(licence.id, p.id));
      else if (plusGrande(achat.taille, p.taille)) {
        const { inclus, plafond } = o.formules[achat.taille];
        const plus = plafond === null ? p.plus : Math.min(p.plus, plafond - inclus);
        await tx.update(licence).set({ taille: achat.taille, inclus, plus }).where(eq(licence.id, p.id));
      }
    }
  }

  async function annuler(id: string, seulementDe?: string) {
    const [a] = await base
      .update(commande)
      .set({ statut: "annulee" })
      .where(and(eq(commande.id, id), eq(commande.statut, "attente"), seulementDe ? eq(commande.compteId, seulementDe) : undefined))
      .returning({ id: commande.id });
    if (!a) throw refus(409, "Cette commande ne peut plus être annulée.");
  }

  /** Rend l'activité ouverte. Un code inconnu et le code d'un autre compte ont la même réponse. */
  async function activer(u: Utilisateur, code: string): Promise<string> {
    const cle = `licence ${u.id}`;
    if ((await prendreEssai(base, cle)) === null) throw refus(429, "Trop d’erreurs. Attendez 15 minutes, puis réessayez.", "TROP_ESSAIS");
    const ouverte = await base.transaction(async (tx) => {
      const [vue] = await tx
        .select()
        .from(commande)
        .where(and(eq(commande.code, code), eq(commande.compteId, u.id)));
      if (!vue || vue.achat.genre !== "licence") throw refus(400, "Ce code n’appartient pas à votre compte. Vérifiez que vous êtes dans le bon compte, ou écrivez à notre service client.");
      const [e] = await tx.select().from(entreprise).where(eq(entreprise.id, vue.entrepriseId)).for("update");
      const [c] = await tx
        .update(commande)
        .set({ activeeLe: new Date() })
        .where(and(eq(commande.id, vue.id), isNull(commande.activeeLe)))
        .returning();
      if (!c) throw refus(400, `Ce code a déjà été utilisé pour ${e!.nom}.`);
      const { taille, mois, plus } = vue.achat;
      const { inclus } = (await lireOffre(tx)).formules[taille];
      const p = prolonger(await periodesDe(tx, e!.id), { taille, mois, inclus, plus }, Date.now());
      await tx.insert(licence).values({ id: nouvelId(), entrepriseId: e!.id, commandeId: c.id, ...p, debut: new Date(p.debut), fin: new Date(p.fin) });
      return e!.id;
    });
    await oublierEssais(base, cle);
    return ouverte;
  }

  /* ---------- Administration ---------- */

  async function administration(): Promise<Administration> {
    const lignes = await base
      .select({ c: commande, client: user, activite: entreprise.nom })
      .from(commande)
      .innerJoin(user, eq(user.id, commande.compteId))
      .innerJoin(entreprise, eq(entreprise.id, commande.entrepriseId))
      // Celles qui attendent d'abord.
      .orderBy(sql`${commande.statut} <> 'attente'`, desc(commande.numero))
      .limit(100);
    return {
      offre: await lireOffre(),
      commandes: lignes.map(({ c, client, activite }) => ({
        ...versCommande(c),
        // Le code n'appartient qu'au client.
        code: null,
        client: client.name,
        contact: client.phoneNumber ?? client.email,
        activite,
      })),
    };
  }
  async function valider(admin: Utilisateur, id: string) {
    const [c] = await base.select().from(commande).where(eq(commande.id, id));
    if (c && !aVerifier(c.paiement)) throw refus(400, "Ce paiement se confirme tout seul, par l’opérateur.");
    await encaisser(id, admin.id);
  }
  const changerOffre = (admin: Utilisateur, contenu: Offre) =>
    base
      .insert(offre)
      .values({ id: "actuelle", contenu, parUtilisateur: admin.id })
      .onConflictDoUpdate({ target: offre.id, set: { contenu, parUtilisateur: admin.id, modifieLe: new Date() } });

  /** Prévient le propriétaire 30, 10 et 3 jours avant la fin, puis le jour même. */
  async function rappeler() {
    const maintenant = Date.now();
    const lignes = await base
      .select({ id: entreprise.id, nom: entreprise.nom, u: user })
      .from(entreprise)
      .innerJoin(membre, eq(membre.entrepriseId, entreprise.id))
      .innerJoin(user, eq(user.id, membre.utilisateurId));
    const periodes = await lirePeriodes(base, [...new Set(lignes.map((l) => l.id))]);
    for (const { id, nom, u } of lignes) {
      const { etat, fin, jusqua, jours } = lireLicence(periodes.get(id)!, maintenant);
      if (etat !== "active" && etat !== "grace") continue;
      const seuil = etat === "grace" ? 0 : [...RAPPELS].reverse().find((s) => jours <= s);
      // Une licence d'un mois ne se rappelle pas le jour de l'achat.
      if (seuil === undefined || (seuil === 30 && periodes.get(id)!.at(-1)!.mois === 1)) continue;
      const [neuf] = await base.insert(rappelLicence).values({ entrepriseId: id, fin: new Date(fin!), seuil }).onConflictDoNothing().returning();
      if (!neuf) continue;
      const texte =
        seuil === 0
          ? `La licence de ${nom} est terminée. Vous pouvez encore enregistrer jusqu’au ${jourLisible(jusqua!)}. Rien n’est effacé.`
          : `La licence de ${nom} finit le ${jourLisible(fin!)}. Prolongez quand vous voulez : vos jours restants sont gardés.`;
      await ecrireAuClient(u.id, "Votre licence Fiessou", texte);
      if (u.phoneNumber && u.phoneNumberVerified) await messager.telephone(u.phoneNumber, texte, "whatsapp").catch(console.error);
    }
  }

  return {
    essai,
    lireOffre: () => lireOffre(),
    lirePeriodes,
    periodesDe,
    appliquer,
    pour,
    refusOperation,
    refusNouvelAcces,
    lire,
    commander,
    encaisser,
    annuler,
    activer,
    administration,
    valider,
    changerOffre,
    rappeler,
  };
}
export type Licences = ReturnType<typeof creerLicences>;
