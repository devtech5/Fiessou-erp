import { beforeAll, describe, expect, it } from "vitest";

import { cleDiscussion, CLE_DIRECTION, nouvelId, type Contenu, type Corps, type Fichier, type Membre } from "@fiessou/noyau";

import { ouvrirApplication, type Application } from "./aide.ts";
import { societe } from "./societe.ts";

let app: Application;
beforeAll(async () => {
  app = await ouvrirApplication({ exemple: true });
}, 60_000);

const direction: Membre = { cle: CLE_DIRECTION, nom: "La direction" };
const membre = (p: { id: string; nom: string }): Membre => ({ cle: p.id, nom: p.nom });
const message = (
  de: Membre,
  membres: Membre[],
  contenu: Contenu | string,
  conversation = cleDiscussion(membres[0]!.cle, membres[1]!.cle),
) =>
  ({
    conversation,
    membres,
    pour: membres.map((m) => m.cle),
    de: de.cle,
    contenu: typeof contenu === "string" ? { genre: "texte", texte: contenu } : contenu,
    fichier: null,
  }) satisfies Corps<"message.envoye">;

type Societe = Awaited<ReturnType<typeof societe>>;
type Appeler = Societe["patron"]["appeler"];
const deposer = (appeler: Appeler, id: string, nom = "Contrat.pdf", contenu = "contenu") =>
  appeler(`/entreprises/${id}/fichiers/${nouvelId()}?nom=${encodeURIComponent(nom)}`, new TextEncoder().encode(contenu), "PUT");
const depose = async (...a: Parameters<typeof deposer>) => (await (await deposer(...a)).json()) as Fichier;

describe("messagerie", () => {
  it("un message n'arrive qu'aux participants, pas même à la direction", async () => {
    const s = await societe(app);
    const [awa, serge, mariam] = [
      await s.embaucher("Awa", "gerant"),
      await s.embaucher("Serge", "employe"),
      await s.embaucher("Mariam", "employe"),
    ];
    const deux = [membre(serge.moi), membre(mariam.moi)];
    await serge.depot.ajouter("message.envoye", message(deux[0]!, deux, "Tu viens ?"));
    for (const x of [serge, mariam, awa, s]) await x.synchro();
    for (const x of [awa, s]) expect((await x.depot.etat(0)).conversations).toEqual([]);
    const [chez] = (await mariam.depot.etat(0)).conversations;
    expect(chez).toMatchObject({ nonLus: [expect.any(String)], messages: [{ auteur: "Serge", contenu: { texte: "Tu viens ?" } }] });

    const base = { conversation: chez!.cle, pour: deux.map((m) => m.cle), de: mariam.moi.id };
    await mariam.depot.ajouter("message.lu", { ...base, messages: chez!.nonLus });
    await expect(mariam.depot.ajouter("message.retire", { ...base, messageId: chez!.nonLus[0]! })).rejects.toThrow("Seul son auteur");
    await expect(mariam.depot.ajouter("message.envoye", message(deux[0]!, deux, "Faux"))).rejects.toThrow("autre personne");
    for (const x of [mariam, serge]) await x.synchro();
    expect((await serge.depot.etat(0)).conversations[0]!.messages[0]!.lusPar).toEqual([mariam.moi.id]);
    expect((await mariam.depot.etat(0)).conversations[0]!.nonLus).toEqual([]);
    // Pour écrire, chacun connaît les noms et les postes, rien de plus.
    const { annuaire, equipe } = (await serge.depot.etat(0)).entreprise!;
    expect(equipe).toEqual([]);
    expect(annuaire!.map((c) => Object.keys(c).sort())).toEqual(Array(4).fill(["cle", "nom", "poste"]));
  });

  it("un groupe : sondage à réponse unique, et plus rien pour qui en est retiré", async () => {
    const s = await societe(app);
    const [serge, mariam] = [await s.embaucher("Serge", "employe"), await s.embaucher("Mariam", "employe")];
    const tous = [direction, membre(serge.moi), membre(mariam.moi)];
    const conversation = nouvelId();
    const groupe = { conversation, nom: "Chantier", pour: tous.map((m) => m.cle), de: CLE_DIRECTION };
    await s.depot.ajouter("message.groupe", { ...groupe, membres: tous });
    const sondage: Contenu = { genre: "sondage", question: "Quand ?", options: ["7 h", "8 h"], multiple: false };
    const messageId = await s.depot.ajouter("message.envoye", message(direction, tous, sondage, conversation));
    for (const x of [s, serge, mariam]) await x.synchro();
    const reponse = { conversation, pour: groupe.pour, de: serge.moi.id, messageId };
    await expect(serge.depot.ajouter("message.reponse", { ...reponse, choix: ["0", "1"] })).rejects.toThrow("Une seule");
    await expect(serge.depot.ajouter("message.reponse", { ...reponse, choix: ["5"] })).rejects.toThrow("inconnue");
    await serge.depot.ajouter("message.reponse", { ...reponse, choix: ["1"] });
    await serge.synchro();
    await s.depot.ajouter("message.groupe", { ...groupe, membres: tous.slice(0, 2) });
    await s.synchro();
    await s.depot.ajouter("message.envoye", message(direction, tous.slice(0, 2), "Entre nous", conversation));
    for (const x of [s, serge, mariam]) await x.synchro();
    expect((await s.depot.etat(0)).conversations[0]!.messages[0]!.reponses).toEqual({ [serge.moi.id]: ["1"] });
    expect((await serge.depot.etat(0)).conversations[0]!.messages).toHaveLength(2);
    const chezMariam = (await mariam.depot.etat(0)).conversations[0]!;
    expect(chezMariam).toMatchObject({ ouverte: false, messages: [{ id: messageId }] });
  });
});

describe("fichiers", () => {
  it("un fichier ne s'ouvre qu'avec la fiche ou le message qui le porte", async () => {
    const s = await societe(app);
    const [awa, serge, mariam] = [
      await s.embaucher("Awa", "gerant"),
      await s.embaucher("Serge", "employe"),
      await s.embaucher("Mariam", "employe"),
    ];
    const fichier = await depose(serge.appeler, s.id);
    const adresse = `/entreprises/${s.id}/fichiers/${fichier.id}`;
    // Pas encore rattaché : personne ne l'ouvre.
    expect((await serge.appeler(adresse)).status).toBe(404);
    const archive = { registre: "archives", ficheId: nouvelId(), pour: [serge.moi.id] };
    await serge.depot.ajouter("fiche.creee", { ...archive, par: serge.moi, valeurs: { titre: "Diplôme" } });
    await serge.depot.ajouter("fiche.fichier", { ...archive, fichier: { ...fichier, empreinte: "0".repeat(64) } });
    for (const x of [serge, mariam, awa, s]) await x.synchro();
    const r = await serge.appeler(adresse);
    expect(await r.text()).toBe("contenu");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    // Ni un collègue ni un gérant : la fiche leur est cachée, le fichier aussi.
    for (const x of [mariam, awa]) {
      expect((await x.appeler(adresse)).status).toBe(404);
      expect((await x.depot.etat(0)).fiches).toEqual([]);
    }
    expect((await s.patron.appeler(adresse)).status).toBe(200);
    // L'empreinte enregistrée est celle du serveur, pas celle que l'appareil annonce.
    expect((await s.depot.etat(0)).fiches[0]!.fichiers).toMatchObject([{ empreinte: fichier.empreinte, auteur: "Serge" }]);
  });

  it("refuse un programme, un fichier vide et le fichier d'un autre", async () => {
    const s = await societe(app);
    const serge = await s.embaucher("Serge", "employe");
    expect((await deposer(serge.appeler, s.id, "virus.exe")).status).toBe(400);
    expect((await deposer(serge.appeler, s.id, "vide.pdf", "")).status).toBe(400);
    expect((await deposer(serge.appeler, nouvelId())).status).toBe(404);
    const fichier = await depose(s.patron.appeler, s.id);
    const archive = { registre: "archives", ficheId: nouvelId(), pour: [serge.moi.id] };
    await serge.depot.ajouter("fiche.creee", { ...archive, par: serge.moi, valeurs: { titre: "Essai" } });
    await serge.depot.ajouter("fiche.fichier", { ...archive, fichier });
    await serge.synchro();
    expect((await serge.depot.etat(0)).refus).toMatchObject([{ raison: expect.stringContaining("pas arrivé") }]);
  });

  it("une archive se scelle après 24 heures", async () => {
    const s = await societe(app);
    const archive = { registre: "archives", ficheId: nouvelId(), pour: [] };
    const vieille = { id: nouvelId(), type: "fiche.creee" as const, faiteLe: Date.now() - 25 * 3_600_000 };
    await s.patron.synchro(s.id, {
      appareil: { id: nouvelId(), nom: "Essai" },
      depuis: 0,
      tour: null,
      operations: [{ ...vieille, corps: { ...archive, numero: null, par: null, valeurs: { titre: "Bail" } } }],
    });
    await s.synchro();
    await expect(s.depot.ajouter("fiche.modifiee", { ...archive, valeurs: { titre: "Autre" } })).rejects.toThrow("réservée");
    await expect(s.depot.ajouter("fiche.retiree", archive)).rejects.toThrow("réservée");
  });
});
