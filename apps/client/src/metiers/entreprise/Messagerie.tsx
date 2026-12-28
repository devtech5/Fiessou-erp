import { Fragment, useEffect, useRef, useState } from "react";

import {
  apercuMessage,
  avecDemandes,
  CLE_DIRECTION,
  cleDiscussion,
  depouiller,
  jourDe,
  jourLong,
  mesCles,
  nouvelId,
  REPONSES_EVENEMENT,
  type Contact,
  type Contenu,
  type Conversation,
  type Entreprise,
  type Fichier,
  type Membre,
  type Message,
} from "@fiessou/noyau";

import { noter, synchroMaintenant } from "../../magasin.ts";
import { date, Erreur, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, PasOuvert, pluriel } from "./commun.tsx";
import { BoutonFichier, LienFichier } from "./Fichiers.tsx";

/** Tant qu'une discussion est ouverte, on n'attend pas la prochaine synchronisation ordinaire. */
const RYTHME_DISCUSSION = 4000;

/** Sous quel nom j'écris, et à qui je peux écrire. */
function carnet(e: Entreprise): { moi: Membre; contacts: Contact[] } {
  const miennes = mesCles({ role: e.role, personneId: e.moi?.id ?? null });
  const moi = e.moi ? { cle: e.moi.id, nom: e.moi.nom } : { cle: CLE_DIRECTION, nom: "La direction" };
  return { moi, contacts: (e.annuaire ?? []).filter((c) => !miennes.includes(c.cle)) };
}
const nomDe = (c: Conversation) => c.nom ?? c.membres.find((m) => m.cle !== c.moi)?.nom ?? "Discussion";
const quand = (t: number) => (jourDe(t) === aujourdhui() ? heure(t) : date(t));

/** #messagerie, #messagerie-nouvelle, #messagerie-groupe, #messagerie-membres.<groupe>, #messagerie-<discussion>. */
export function Messagerie({ etat, argument = "messagerie" }: PropsEcran) {
  const e = etat.entreprise!;
  if (!avecDemandes(e)) return <PasOuvert />;
  const { moi, contacts } = carnet(e);
  if (argument === "messagerie") return <Liste conversations={etat.conversations} />;
  if (argument === "nouvelle") return <Nouvelle moi={moi} contacts={contacts} />;
  if (argument === "groupe") return <Groupe moi={moi} contacts={contacts} />;
  if (argument.startsWith("membres.")) {
    const groupe = etat.conversations.find((c) => c.cle === argument.slice("membres.".length));
    return groupe?.ouverte ? <Groupe moi={moi} contacts={contacts} groupe={groupe} /> : <Introuvable />;
  }
  const connue = etat.conversations.find((c) => c.cle === argument);
  if (connue) return <Discussion c={connue} />;
  // La première fois, la discussion n'existe que dans l'adresse.
  const autre = contacts.find((c) => cleDiscussion(c.cle, moi.cle) === argument);
  if (!autre) return <Introuvable />;
  const membres = [moi, { cle: autre.cle, nom: autre.nom }];
  return <Discussion c={{ cle: argument, nom: null, membres, ouverte: true, moi: moi.cle, messages: [], nonLus: [] }} />;
}

const Introuvable = () => (
  <>
    <p>Cette discussion est introuvable sur cet appareil.</p>
    <a className="retour" href="#messagerie">Retour aux discussions</a>
  </>
);

function Liste({ conversations }: { conversations: Conversation[] }) {
  return (
    <>
      <h1>Messagerie</h1>
      <div className="deux">
        <a className="bouton" href="#messagerie-nouvelle">
          Écrire
        </a>
        <a className="bouton creux" href="#messagerie-groupe">
          Nouveau groupe
        </a>
      </div>
      {conversations.length === 0 && <p className="doux">Vos discussions s’afficheront ici.</p>}
      <ul className="liste">
        {conversations.map((c) => {
          const dernier = c.messages.at(-1);
          return (
            <li key={c.cle}>
              <a className="ligne-message" href={`#messagerie-${c.cle}`}>
                <b>{nomDe(c)}</b>
                <span className="doux">{dernier && quand(dernier.le)}</span>
                <span className="doux coupe">
                  {dernier
                    ? `${dernier.de === c.moi ? "Vous : " : c.nom ? `${auteurDe(c, dernier)} : ` : ""}${apercuMessage(dernier)}`
                    : "Aucun message"}
                </span>
                {c.nonLus.length > 0 && (
                  <span className="a-lire" aria-label={pluriel(c.nonLus.length, "message") + " à lire"}>
                    {c.nonLus.length}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Nouvelle({ moi, contacts }: { moi: Membre; contacts: Contact[] }) {
  return (
    <>
      <h1>Écrire à un collègue</h1>
      {contacts.length === 0 && <p>Personne d’autre n’a encore d’accès à Fiessou dans cette entreprise.</p>}
      <ul className="liste">
        {contacts.map((c) => (
          <li key={c.cle}>
            <a className="ligne-message" href={`#messagerie-${cleDiscussion(moi.cle, c.cle)}`}>
              <b>{c.nom}</b>
              <span />
              <span className="doux">{c.poste}</span>
            </a>
          </li>
        ))}
      </ul>
      <a className="retour" href="#messagerie">Retour aux discussions</a>
    </>
  );
}

function Groupe({ moi, contacts, groupe }: { moi: Membre; contacts: Contact[]; groupe?: Conversation }) {
  const [choisis, definir] = useState<string[]>(() => groupe?.membres.map((m) => m.cle).filter((c) => c !== groupe.moi) ?? []);
  const { enCours, erreur, lancer } = useAction();
  // Quelqu'un dont l'accès a été retiré reste visible dans le groupe où il est.
  const anciens = (groupe?.membres ?? []).filter((m) => m.cle !== groupe!.moi && !contacts.some((c) => c.cle === m.cle));
  const tous = [...contacts, ...anciens.map((m) => ({ ...m, poste: "" }))];
  const de = groupe?.moi ?? moi.cle;
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const nom = String(new FormData(ev.currentTarget).get("nom"));
        void lancer(async () => {
          if (choisis.length === 0) throw new Error("Choisissez au moins une personne.");
          const membres = [
            groupe?.membres.find((m) => m.cle === de) ?? moi,
            ...tous.filter((c) => choisis.includes(c.cle)).map((c) => ({ cle: c.cle, nom: c.nom })),
          ];
          const conversation = groupe?.cle ?? nouvelId();
          const pour = [...new Set([...membres, ...(groupe?.membres ?? [])].map((m) => m.cle))];
          await noter("message.groupe", { conversation, pour, de, nom, membres });
          location.hash = `#messagerie-${conversation}`;
        });
      }}
    >
      <h1>{groupe ? "Modifier le groupe" : "Nouveau groupe"}</h1>
      <Champ titre="Nom du groupe" name="nom" required pattern=".*\S.*" maxLength={160} defaultValue={groupe?.nom ?? ""} />
      <fieldset className="serre">
        <legend>Membres ({choisis.length + 1}, avec vous)</legend>
        {tous.map((c) => (
          <label key={c.cle} className="option">
            <input
              type="checkbox"
              checked={choisis.includes(c.cle)}
              onChange={(x) => definir(x.target.checked ? [...choisis, c.cle] : choisis.filter((y) => y !== c.cle))}
            />
            {[c.nom, c.poste].filter(Boolean).join(", ")}
          </label>
        ))}
      </fieldset>
      <p className="doux">Une personne ajoutée ne voit pas les messages d’avant son arrivée.</p>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {groupe ? "Enregistrer" : "Créer le groupe"}
      </button>
      <a className="retour" href={groupe ? `#messagerie-${groupe.cle}` : "#messagerie"}>Annuler</a>
    </form>
  );
}

const auteurDe = (c: Conversation, m: Message) => c.membres.find((x) => x.cle === m.de)?.nom ?? m.auteur ?? "Ancien membre";

function Discussion({ c }: { c: Conversation }) {
  const fin = useRef<HTMLDivElement>(null);
  const base = { conversation: c.cle, pour: c.membres.map((m) => m.cle), de: c.moi };
  const nombre = c.messages.length;
  const aLire = c.ouverte ? c.nonLus.join(" ") : "";
  useEffect(() => {
    // Les accolades comptent : cet appel rend une promesse, que React prendrait pour un nettoyage.
    void fin.current?.scrollIntoView({ block: "end" });
  }, [nombre]);
  useEffect(() => {
    const suivre = setInterval(() => document.visibilityState === "visible" && void synchroMaintenant(), RYTHME_DISCUSSION);
    return () => clearInterval(suivre);
  }, []);
  useEffect(() => {
    const lire = () => {
      if (aLire && document.visibilityState === "visible") void noter("message.lu", { ...base, messages: aLire.split(" ").slice(-500) });
    };
    lire();
    document.addEventListener("visibilitychange", lire);
    return () => document.removeEventListener("visibilitychange", lire);
    // Seule l'arrivée d'un message non lu compte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aLire]);
  return (
    <>
      <div className="entre">
        <h1>{nomDe(c)}</h1>
        <a href="#messagerie">Discussions</a>
      </div>
      {c.nom && (
        <p className="doux">
          {c.membres.map((m) => (m.cle === c.moi ? "Vous" : m.nom)).join(", ")}.{" "}
          {c.ouverte && <a href={`#messagerie-membres.${c.cle}`}>Modifier le groupe</a>}
        </p>
      )}
      <div className="discussion" role="log" aria-label="Messages">
        {nombre === 0 && <p className="doux">Écrivez le premier message.</p>}
        {c.messages.map((m, i) => (
          <Fragment key={m.id}>
            {jourDe(m.le) !== jourDe(c.messages[i - 1]?.le ?? 0) && <p className="doux jour">{jourLong(jourDe(m.le))}</p>}
            <Bulle c={c} m={m} />
          </Fragment>
        ))}
      </div>
      {c.ouverte ? <Ecrire c={c} /> : <p className="message">Vous ne faites plus partie de ce groupe.</p>}
      <div ref={fin} />
    </>
  );
}

function Bulle({ c, m }: { c: Conversation; m: Message }) {
  const { enCours, erreur, lancer } = useAction();
  const base = { conversation: c.cle, pour: c.membres.map((x) => x.cle), de: c.moi, messageId: m.id };
  const mien = m.de === c.moi;
  const autres = c.membres.length - 1;
  const lus = new Set(m.lusPar.filter((x) => x !== m.de)).size;
  const repondre = (choix: string[]) => void lancer(() => noter("message.reponse", { ...base, choix }));
  return (
    <article className={mien ? "bulle mienne" : "bulle"}>
      {!mien && c.nom && <strong>{auteurDe(c, m)}</strong>}
      {m.retire ? (
        <p className="doux">Message retiré</p>
      ) : (
        <>
          <Corps m={m} moi={c.moi} actif={c.ouverte && !enCours} repondre={repondre} />
          {m.fichier && (m.attente ? <p>{m.fichier.nom}</p> : <LienFichier fichier={m.fichier} />)}
        </>
      )}
      <p className="doux pied">
        {heure(m.le)}
        {mien && !m.retire && (
          <>
            {", "}
            {m.attente ? "à envoyer" : lus === 0 ? "envoyé" : autres === 1 ? "lu" : `lu par ${lus} sur ${autres}`}{" "}
            <button className="lien" disabled={enCours} onClick={() => void lancer(() => noter("message.retire", base))}>
              Retirer
            </button>
          </>
        )}
      </p>
      <Erreur texte={erreur} />
    </article>
  );
}

function Corps({ m, moi, actif, repondre }: { m: Message; moi: string; actif: boolean; repondre: (choix: string[]) => void }) {
  const { contenu } = m;
  const mes = m.reponses[moi] ?? [];
  const { votants, votes, part } = depouiller(m);
  if (contenu.genre === "texte") return contenu.texte ? <p className="texte-long">{contenu.texte}</p> : null;
  if (contenu.genre === "sondage")
    return (
      <div className="serre">
        <b>{contenu.question}</b>
        {contenu.options.map((o, i) => {
          const choix = String(i);
          const oui = mes.includes(choix);
          const suite = oui ? mes.filter((x) => x !== choix) : contenu.multiple ? [...mes, choix] : [choix];
          return (
            <button key={o} className="vote" aria-pressed={oui} disabled={!actif} onClick={() => repondre(suite)}>
              <span>{o}</span> <b>{votes(choix)}</b>
              <i style={{ width: `${part(choix)}%` }} />
            </button>
          );
        })}
        <p className="doux">
          {votants === 0 ? "Aucune réponse" : pluriel(votants, "réponse")}
          {contenu.multiple && ", plusieurs choix possibles"}
        </p>
      </div>
    );
  return (
    <div className="serre">
      <b>{contenu.titre}</b>
      <p>{[jourLong(contenu.date), contenu.heure && `à ${contenu.heure}`, contenu.lieu].filter(Boolean).join(", ")}</p>
      <div className="pastilles">
        {Object.entries(REPONSES_EVENEMENT).map(([cle, nom]) => (
          <button key={cle} aria-pressed={mes.includes(cle)} disabled={!actif} onClick={() => repondre([cle])}>
            {nom} {votes(cle) > 0 && `(${votes(cle)})`}
          </button>
        ))}
      </div>
    </div>
  );
}

type Mode = "texte" | "sondage" | "evenement";
function Ecrire({ c }: { c: Conversation }) {
  const [mode, definirMode] = useState<Mode>("texte");
  const [texte, definirTexte] = useState("");
  const [fichier, definirFichier] = useState<Fichier | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const envoyer = (contenu: Contenu) =>
    void lancer(async () => {
      const { cle: conversation, membres, moi: de } = c;
      await noter("message.envoye", { conversation, pour: membres.map((m) => m.cle), membres, de, contenu, fichier });
      definirTexte("");
      definirFichier(null);
      definirMode("texte");
    });
  if (mode !== "texte")
    return (
      <form
        className="carte pile"
        onSubmit={(ev) => {
          ev.preventDefault();
          const d = new FormData(ev.currentTarget);
          const lire = (nom: string) => String(d.get(nom) ?? "").trim();
          const options = lire("options")
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean);
          envoyer(
            mode === "sondage"
              ? { genre: "sondage", question: lire("question"), options, multiple: d.has("multiple") }
              : { genre: "evenement", titre: lire("titre"), date: lire("date"), heure: lire("heure") || null, lieu: lire("lieu") },
          );
        }}
      >
        <h2>{mode === "sondage" ? "Sondage" : "Événement"}</h2>
        {mode === "sondage" ? (
          <>
            <Champ titre="Question" name="question" required maxLength={200} autoFocus />
            <label className="champ">
              Réponses proposées, une par ligne
              <textarea name="options" rows={4} required />
            </label>
            <label className="option">
              <input type="checkbox" name="multiple" />
              Plusieurs réponses possibles
            </label>
          </>
        ) : (
          <>
            <Champ titre="Titre" name="titre" required maxLength={200} autoFocus />
            <div className="deux">
              <Champ titre="Date" name="date" type="date" required defaultValue={aujourdhui()} />
              <Champ titre="Heure (facultatif)" name="heure" type="time" />
            </div>
            <Champ titre="Lieu (facultatif)" name="lieu" maxLength={160} />
          </>
        )}
        <Erreur texte={erreur} />
        <button className="bouton" disabled={enCours}>
          Envoyer
        </button>
        <button type="button" className="lien" onClick={() => definirMode("texte")}>
          Annuler
        </button>
      </form>
    );
  return (
    <form
      className="serre"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (texte.trim() || fichier) envoyer({ genre: "texte", texte: texte.trim() });
      }}
    >
      <label className="champ">
        Votre message
        <textarea rows={2} maxLength={4000} value={texte} onChange={(e) => definirTexte(e.target.value)} />
      </label>
      {fichier && (
        <p className="entre">
          {fichier.nom}
          <button type="button" className="lien" onClick={() => definirFichier(null)}>
            Retirer
          </button>
        </p>
      )}
      <Erreur texte={erreur} />
      <button className="bouton" disabled={enCours || (!texte.trim() && !fichier)}>
        Envoyer
      </button>
      <div className="gestes-fiche">
        <BoutonFichier texte="Joindre un fichier" occupe={enCours} lancer={lancer} recu={definirFichier} />
        <button type="button" className="bouton creux" onClick={() => definirMode("sondage")}>
          Sondage
        </button>
        <button type="button" className="bouton creux" onClick={() => definirMode("evenement")}>
          Événement
        </button>
      </div>
    </form>
  );
}
