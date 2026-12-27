import { z } from "zod";

import { heure, id, jour } from "../champs.ts";
import type { Base } from "../depot.ts";
import { schemaFichier } from "../fichiers.ts";
import type { Operation } from "../operations.ts";
import type { Extension, Passee, Qui } from "./extension.ts";

/**
 * La messagerie interne, reprise de Maria Suite : discussions à deux et
 * groupes, sondages, événements et fichiers, entre les personnes de
 * l'entreprise seulement.
 *
 * Un message n'est envoyé qu'aux participants. La direction ne lit pas les
 * discussions où elle n'est pas.
 */

/** Le propriétaire n'a pas toujours une fiche dans le personnel : on lui écrit sous ce nom. */
export const CLE_DIRECTION = "direction";
const cle = z.union([id, z.literal(CLE_DIRECTION)]);
const membre = z.object({ cle, nom: z.string().trim().min(1).max(160) });
export type Membre = z.infer<typeof membre>;

const court = z.string().trim().min(1).max(200);
const contenu = z.discriminatedUnion("genre", [
  z.object({ genre: z.literal("texte"), texte: z.string().trim().max(4000) }),
  z.object({
    genre: z.literal("sondage"),
    question: court,
    options: z
      .array(z.string().trim().min(1).max(100))
      .min(2, "Proposez au moins deux réponses")
      .max(12)
      .refine((o) => new Set(o.map((x) => x.toLocaleLowerCase("fr"))).size === o.length, "Deux réponses sont identiques"),
    multiple: z.boolean(),
  }),
  z.object({
    genre: z.literal("evenement"),
    titre: court,
    date: jour,
    heure: heure.nullable(),
    lieu: z.string().trim().max(160),
  }),
]);
export type Contenu = z.infer<typeof contenu>;
export const REPONSES_EVENEMENT = { oui: "Je viens", peut_etre: "Peut-être", non: "Je ne viens pas" } as const;

const commun = {
  conversation: z.string().min(1).max(80),
  /** Qui reçoit : les participants, et eux seuls. */
  pour: z.array(cle).min(2).max(200),
  de: cle,
};
export const corpsMessagerie = {
  /** Crée un groupe, ou change son nom et sa composition. */
  "message.groupe": z.object({ ...commun, nom: court, membres: z.array(membre).min(2).max(200) }),
  "message.envoye": z
    .object({ ...commun, membres: z.array(membre).min(2).max(200), contenu, fichier: schemaFichier.nullable().default(null) })
    .refine((m) => m.contenu.genre !== "texte" || m.contenu.texte !== "" || m.fichier, "Écrivez un message"),
  "message.lu": z.object({ ...commun, messages: z.array(id).min(1).max(500) }),
  "message.reponse": z.object({ ...commun, messageId: id, choix: z.array(z.string().max(12)).max(12) }),
  "message.retire": z.object({ ...commun, messageId: id }),
} as const;
type OperationMessage = Extract<Operation, { type: keyof typeof corpsMessagerie }>;
const estMessage = (op: { type: string }): op is OperationMessage => op.type.startsWith("message.");

/** Une seule discussion par paire, que l'un ou l'autre l'ouvre. */
export const cleDiscussion = (a: string, b: string) => [a, b].sort().join(":");
/** Les noms sous lesquels cette personne reçoit des messages. */
export const mesCles = (qui: Qui): string[] => [
  ...(qui.personneId ? [qui.personneId] : []),
  ...(qui.role === "proprietaire" ? [CLE_DIRECTION] : []),
];
export const voitMessage = (qui: Qui, corps: unknown) => {
  const { pour } = corps as { pour: string[] };
  return mesCles(qui).some((c) => pour.includes(c));
};

function refusMessage(op: Operation, qui: Qui, passees: readonly Passee[]): string | null {
  if (!estMessage(op)) return null;
  const { conversation, pour, de } = op.corps;
  if (!mesCles(qui).includes(de) || !pour.includes(de)) return "Ce message porte le nom d’une autre personne";
  const memes = (liste: readonly Membre[]) => liste.length === pour.length && liste.every((m) => pour.includes(m.cle));
  const avant = (passees as readonly OperationMessage[]).filter((p) => p.corps.conversation === conversation);
  const groupes = avant.filter((p) => p.type === "message.groupe");
  const groupe = groupes.at(-1);

  if (op.type === "message.groupe") {
    if (conversation.includes(":")) return "Cette discussion n’est pas un groupe";
    if (groupe && !groupe.corps.membres.some((m) => m.cle === de)) return "Vous ne faites plus partie de ce groupe";
    // Les personnes retirées l'apprennent : elles restent destinataires de ce changement.
    return op.corps.membres.every((m) => pour.includes(m.cle)) ? null : "Un membre du groupe manque";
  }
  if (conversation.includes(":")) {
    if (pour.length !== 2 || conversation !== cleDiscussion(pour[0]!, pour[1]!)) return "Cette discussion n’est pas la vôtre";
  } else {
    if (!groupe) return "Groupe introuvable";
    if (!groupe.corps.membres.some((m) => m.cle === de)) return "Vous ne faites plus partie de ce groupe";
    // Un message écrit sans réseau part à la composition que l'appareil connaissait.
    const connus = new Set(groupes.flatMap((g) => g.corps.membres.map((m) => m.cle)));
    if (pour.some((p) => !connus.has(p))) return "Cette personne n’est pas dans le groupe";
  }
  if (op.type === "message.envoye") return memes(op.corps.membres) ? null : "Les participants ne correspondent pas";
  if (op.type === "message.lu") return null;
  const cible = avant.find((p) => p.type === "message.envoye" && p.id === op.corps.messageId);
  if (!cible || cible.type !== "message.envoye") return "Message introuvable";
  if (op.type === "message.retire") return cible.corps.de === de ? null : "Seul son auteur retire un message";
  const { contenu: c } = cible.corps;
  if (c.genre === "texte") return "On ne répond ainsi qu’à un sondage ou à un événement";
  const { choix } = op.corps;
  if (c.genre === "evenement") return choix.length === 1 && Object.hasOwn(REPONSES_EVENEMENT, choix[0]!) ? null : "Réponse inconnue";
  if (!c.multiple && choix.length > 1) return "Une seule réponse est permise";
  return choix.every((x) => /^\d+$/.test(x) && Number(x) < c.options.length) ? null : "Réponse inconnue";
}

export const extensionMessagerie: Extension = {
  // Comme les fiches : tout se rejoue depuis le journal.
  tables: {},
  appliquer: async () => undefined,
  suite: (op) => (estMessage(op) ? { prefixe: "message.", champs: [[["conversation"], op.corps.conversation]] } : null),
  controler: refusMessage,
};

export interface Message {
  id: string;
  de: string;
  auteur: string | null;
  le: number;
  contenu: Contenu;
  fichier: z.infer<typeof schemaFichier> | null;
  retire: boolean;
  /** Pas encore parti de cet appareil. */
  attente: boolean;
  lusPar: string[];
  reponses: Record<string, string[]>;
}
export interface Conversation {
  cle: string;
  /** Null : discussion à deux. */
  nom: string | null;
  membres: Membre[];
  /** Je peux encore y écrire. */
  ouverte: boolean;
  /** Mon nom dans cette discussion. */
  moi: string;
  messages: Message[];
  nonLus: string[];
}

/** Les plus récents suffisent à l'écran ; le journal garde tout. */
const MESSAGES_MONTRES = 200;

export async function lireConversations(base: Base, qui: Qui): Promise<Conversation[]> {
  const cles = mesCles(qui);
  if (cles.length === 0) return [];
  const lignes = await base.lire<{ id: string; type: string; corps: string; le: number; auteur: string | null; attente: number }>(
    `SELECT id, type, corps, faite_le AS le, auteur, rang IS NULL AS attente FROM operation
     WHERE type >= 'message.' AND type < 'message/' AND refus IS NULL ORDER BY faite_le, id`,
  );
  const conversations = new Map<string, Conversation>();
  const messages = new Map<string, Message>();
  const suites: OperationMessage[] = [];
  for (const l of lignes) {
    const op = { ...l, corps: JSON.parse(l.corps) } as unknown as OperationMessage;
    if (op.type !== "message.groupe" && op.type !== "message.envoye") {
      // L'horloge d'un autre appareil peut placer une réponse avant son message.
      suites.push(op);
      continue;
    }
    const { conversation: c, membres } = op.corps;
    let conv = conversations.get(c);
    if (!conv) {
      conv = { cle: c, nom: null, membres, ouverte: true, moi: "", messages: [], nonLus: [] };
      conversations.set(c, conv);
    }
    if (op.type === "message.groupe") {
      Object.assign(conv, { nom: op.corps.nom, membres });
      continue;
    }
    const m: Message = {
      id: l.id,
      de: op.corps.de,
      auteur: l.auteur,
      le: l.le,
      contenu: op.corps.contenu,
      fichier: op.corps.fichier ?? null,
      retire: false,
      attente: l.attente === 1,
      lusPar: [],
      reponses: {},
    };
    messages.set(l.id, m);
    conv.messages.push(m);
  }
  for (const { type, corps } of suites) {
    if (type === "message.lu") for (const id of corps.messages) messages.get(id)?.lusPar.push(corps.de);
    if (type === "message.reponse") {
      const m = messages.get(corps.messageId);
      if (m) m.reponses[corps.de] = corps.choix;
    }
    if (type === "message.retire") {
      const m = messages.get(corps.messageId);
      if (m?.de === corps.de) m.retire = true;
    }
  }
  for (const c of conversations.values()) {
    c.moi = c.membres.find((m) => cles.includes(m.cle))?.cle ?? cles[0]!;
    c.ouverte = c.membres.some((m) => m.cle === c.moi);
    c.nonLus = c.messages.filter((m) => !cles.includes(m.de) && !m.retire && !cles.some((x) => m.lusPar.includes(x))).map((m) => m.id);
    c.messages = c.messages.slice(-MESSAGES_MONTRES);
  }
  const dernier = (c: Conversation) => c.messages.at(-1)?.le ?? Number.MAX_SAFE_INTEGER;
  return [...conversations.values()].sort((a, b) => dernier(b) - dernier(a));
}

/** Parts en pourcentages entiers des votants, comme dans Maria Suite. */
export function depouiller(m: Message): { votants: number; votes: (choix: string) => number; part: (choix: string) => number } {
  const reponses = Object.values(m.reponses).filter((r) => r.length > 0);
  const votes = (choix: string) => reponses.filter((r) => r.includes(choix)).length;
  return {
    votants: reponses.length,
    votes,
    part: (choix) => (reponses.length === 0 ? 0 : Math.floor((100 * votes(choix)) / reponses.length)),
  };
}

/** L'aperçu d'un message, dans la liste des discussions. */
export function apercuMessage(m: Message): string {
  if (m.retire) return "Message retiré";
  if (m.contenu.genre === "sondage") return `Sondage : ${m.contenu.question}`;
  if (m.contenu.genre === "evenement") return `Événement : ${m.contenu.titre}`;
  return m.contenu.texte || `Fichier : ${m.fichier?.nom ?? ""}`;
}
