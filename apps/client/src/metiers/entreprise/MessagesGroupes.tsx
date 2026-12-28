import { useState } from "react";

import { modulesPour, nomDeFiche, nouvelId, peutSuivre, type Etat, type Fiche, type Point } from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { date, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { lien } from "./champs.tsx";
import { Champ, PasOuvert, pluriel } from "./commun.tsx";
import { ecranRegistre, EtatFiche } from "./Registre.tsx";

const Registres = ecranRegistre("messages_groupes");
/** Le moteur de fiches garde 500 points au plus. */
const DESTINATAIRES_MAX = 500;

export function MessagesGroupes(props: PropsEcran) {
  const { etat, argument = "" } = props;
  if (!modulesPour(etat.entreprise!).some((m) => m.cle === "messages_groupes")) return <PasOuvert />;
  if (argument.startsWith("nouveau.campagnes")) return <Nouveau etat={etat} />;
  const f = etat.fiches.find((x) => x.id === argument && x.registre === "campagnes");
  return f ? <Envoi etat={etat} f={f} /> : <Registres {...props} />;
}

function Nouveau({ etat }: { etat: Etat }) {
  const { moi } = etat.entreprise!;
  const refusent = new Set(etat.fiches.filter((f) => f.registre === "sans_message").map((f) => lien(f.valeurs.client)?.id));
  const joignables = etat.clients.filter((c) => c.telephone && !refusent.has(c.id));
  const [seulementDu, definirSeulementDu] = useState(false);
  const [exclus, definirExclus] = useState<ReadonlySet<string>>(new Set());
  const [message, definirMessage] = useState("Bonjour {nom}, ");
  const { enCours, erreur, lancer } = useAction();
  const proposes = joignables.filter((c) => !seulementDu || c.du > 0);
  const choisis = proposes.filter((c) => !exclus.has(c.id));
  const sans = etat.clients.length - joignables.length;
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const titre = String(new FormData(ev.currentTarget).get("titre")).trim();
        void lancer(async () => {
          if (choisis.length === 0) throw new Error("Choisissez au moins un client.");
          if (choisis.length > DESTINATAIRES_MAX) throw new Error(`${DESTINATAIRES_MAX} clients au plus par message.`);
          const ficheId = nouvelId();
          const destinataires = choisis.map((c) => ({ texte: `${c.nom.slice(0, 120)}, ${c.telephone}`, fait: false }));
          await noter("fiche.creee", {
            registre: "campagnes",
            ficheId,
            pour: moi ? [moi.id] : [],
            par: moi && { id: moi.id, nom: moi.nom },
            valeurs: { titre, message: message.trim(), destinataires },
          });
          location.hash = `#messages_groupes-${ficheId}`;
        });
      }}
    >
      <h1>Nouveau message groupé</h1>
      <Champ titre="Titre, pour vous seul" name="titre" required pattern=".*\S.*" maxLength={160} placeholder="Offre de fin d’année" />
      <label className="champ">
        Message
        <textarea rows={5} required maxLength={1000} value={message} onChange={(e) => definirMessage(e.target.value)} />
        <span className="doux">{"{nom}"} sera remplacé par le nom de chaque client.</span>
      </label>
      {choisis[0] && (
        <div className="serre">
          <h2>Ce que recevra {choisis[0].nom}</h2>
          <p className="bulle texte-long">{message.replaceAll("{nom}", choisis[0].nom)}</p>
        </div>
      )}
      <fieldset className="serre">
        <legend>
          Destinataires : {choisis.length} sur {joignables.length}
        </legend>
        <label className="option">
          <input type="checkbox" checked={seulementDu} onChange={(e) => definirSeulementDu(e.target.checked)} />
          Seulement les clients qui doivent de l’argent
        </label>
        {proposes.length === 0 && <p className="doux">Aucun client avec un numéro de téléphone.</p>}
        <details>
          <summary>Choisir un par un</summary>
          {proposes.map((c) => (
            <label key={c.id} className="option">
              <input
                type="checkbox"
                checked={!exclus.has(c.id)}
                onChange={() =>
                  definirExclus((avant) => {
                    const apres = new Set(avant);
                    if (!apres.delete(c.id)) apres.add(c.id);
                    return apres;
                  })
                }
              />
              {c.nom}
            </label>
          ))}
        </details>
        {sans > 0 && <p className="doux">{pluriel(sans, "client")} sans numéro, ou qui ne veut plus de message.</p>}
      </fieldset>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Préparer l’envoi
      </button>
      <a className="retour" href="#messages_groupes">Annuler</a>
    </form>
  );
}

function Envoi({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  const { enCours, erreur, lancer } = useAction();
  const liste = f.valeurs.destinataires as Point[];
  const message = f.valeurs.message as string;
  const faits = liste.filter((p) => p.fait).length;
  const base = { registre: f.registre, ficheId: f.id, pour: f.pour };
  const peut = f.statut === "en_cours" && peutSuivre(f, { role: e.role, personneId: e.moi?.id ?? null });
  const cocher = (rang: number, fait: boolean) => void lancer(() => noter("fiche.point", { ...base, champ: "destinataires", rang, fait }));
  const statuer = (statut: string) => void lancer(() => noter("fiche.statut", { ...base, statut, note: "" }));
  return (
    <>
      <div className="serre">
        <h1>{nomDeFiche(f)}</h1>
        <p className="etats">
          <EtatFiche f={f} />
        </p>
        <p className="doux">{[f.numero, `le ${date(f.le)}`, f.auteur && `par ${f.auteur}`].filter(Boolean).join(", ")}</p>
      </div>
      <p className="bulle texte-long">{message}</p>
      <section className="serre">
        <h2>
          Envoyés : {faits} sur {liste.length}
        </h2>
        <progress max={liste.length} value={faits} aria-label="Messages envoyés" />
        {peut && <p>Touchez WhatsApp ou SMS : le message est prêt, il reste à l’envoyer. Le client se coche tout seul.</p>}
      </section>
      <ul className="liste">
        {liste.map((p, rang) => {
          const [, nom, telephone] = /^(.*), (\+\d+)$/.exec(p.texte) ?? [null, p.texte, ""];
          const texte = encodeURIComponent(message.replaceAll("{nom}", nom!));
          return (
            <li key={rang}>
              <div className="tete">
                <label className="option pousse">
                  <input type="checkbox" checked={p.fait} disabled={!peut || enCours} onChange={() => cocher(rang, !p.fait)} />
                  {nom}
                </label>
                {peut && !p.fait && telephone && (
                  <div className="pastilles">
                    <a
                      href={`https://wa.me/${telephone.slice(1)}?text=${texte}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`WhatsApp à ${nom}`}
                      onClick={() => cocher(rang, true)}
                    >
                      WhatsApp
                    </a>
                    <a href={`sms:${telephone}?body=${texte}`} aria-label={`SMS à ${nom}`} onClick={() => cocher(rang, true)}>
                      SMS
                    </a>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Erreur texte={erreur} />
      {peut && (
        <div className="deux">
          <button className="bouton" disabled={enCours} onClick={() => statuer("terminee")}>
            Terminer
          </button>
          <button className="bouton creux" disabled={enCours} onClick={() => statuer("annulee")}>
            Annuler
          </button>
        </div>
      )}
      <a className="retour" href="#messages_groupes">Retour à la liste</a>
    </>
  );
}
