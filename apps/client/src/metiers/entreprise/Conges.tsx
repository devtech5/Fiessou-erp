import { useState } from "react";

import {
  dureeConge,
  formatDuree,
  formatJours,
  jourCourt,
  jourLong,
  minutesEntre,
  MOTIFS_PERMISSION,
  NATURES_CONGE,
  nouvelId,
  TRAITEMENTS,
  type Collegue,
  type Conge,
  type Entreprise,
  type NatureConge,
  type Rh,
  type Traitement,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { ChoixCollegue } from "./ChoixCollegue.tsx";
import { aujourdhui, Champ, Choisir, PasOuvert } from "./commun.tsx";

const GENRES = { permission: "Permission", absence: "Absence", conge: "Congé" } as const;
const STATUTS = { attente: "À approuver", accorde: "Accordé", refuse: "Refusé", annule: "Annulé" } as const;
const CLASSES = { attente: "attente", accorde: "payee", refuse: "refusee", annule: "annulee" } as const;
const DIRECTION = ["proprietaire", "gerant"];

export const congesADecider = (rh: Rh, e: Entreprise) =>
  DIRECTION.includes(e.role)
    ? rh.conges.filter((c) => c.statut === "attente" && (e.role === "proprietaire" || c.demandeur.id !== e.moi?.id))
    : [];

export function Conges({ etat, argument }: PropsEcran) {
  const { rh, entreprise: e } = etat;
  if (!rh || !e) return <PasOuvert />;
  if (argument === "nouveau") return <Nouvelle entreprise={e} rh={rh} />;
  const equipe = e.role !== "gardien" && e.role !== "vendeur" && e.role !== "employe" ? e.equipe.filter((c) => c.payeeIci) : [];
  const solde = e.moi && rh.soldes[e.moi.id];
  const enCours = rh.conges.filter((c) => c.statut === "attente");
  const reste = rh.conges.filter((c) => c.statut !== "attente");
  return (
    <>
      <h1>Congés et permissions</h1>
      {solde && (
        <section className="carte serre">
          <h2>Mon solde de congés</h2>
          <p className="total petit">{formatJours(solde.solde)}</p>
          <p className="doux">
            Acquis : {formatJours(solde.acquis)}. Pris : {formatJours(solde.pris)}.
          </p>
        </section>
      )}
      <a className="bouton large" href="#conges-nouveau">
        Nouvelle demande
      </a>
      <section className="pile">
        <h2>À approuver</h2>
        <Liste conges={enCours} rh={rh} entreprise={e} vide="Aucune demande en attente." />
      </section>
      {reste.length > 0 && (
        <section className="pile">
          <h2>Demandes traitées</h2>
          <Liste conges={reste.slice(0, 50)} rh={rh} entreprise={e} vide="" />
        </section>
      )}
      {equipe.length > 0 && <Soldes equipe={equipe} rh={rh} peutReprendre={DIRECTION.includes(e.role)} />}
    </>
  );
}

function Liste({ conges, rh, entreprise, vide }: { conges: Conge[]; rh: Rh; entreprise: Entreprise; vide: string }) {
  if (conges.length === 0) return <p className="doux">{vide}</p>;
  return (
    <ul className="liste">
      {conges.map((c) => (
        <li key={c.id}>
          <div className="tete">
            <div className="pousse">
              {c.demandeur.id === entreprise.moi?.id ? "" : `${c.demandeur.nom}, `}
              {(c.nature ? NATURES_CONGE[c.nature] : `${GENRES[c.genre]}, ${c.motif}`).replace(/^./, (l) =>
                c.demandeur.id === entreprise.moi?.id ? l : l.toLowerCase(),
              )}
              <p className="doux">
                {c.genre === "permission"
                  ? `Le ${jourLong(c.debut)}, de ${c.heureDebut} à ${c.heureFin} (${formatDuree(minutesEntre(c.heureDebut!, c.heureFin!))})`
                  : `Du ${jourCourt(c.debut)} au ${jourCourt(c.fin)}, ${formatJours(dureeConge(c, rh.reglages))}`}
              </p>
              {c.detail && <p>{c.detail}</p>}
              {c.decidePar && (
                <p className="doux">
                  {STATUTS[c.statut]} par {c.decidePar}
                  {c.traitement && `, ${TRAITEMENTS[c.traitement].toLowerCase()}`}
                  {c.raison && `. ${c.raison}`}
                </p>
              )}
            </div>
            <span className={`etat ${CLASSES[c.statut]}`}>{STATUTS[c.statut]}</span>
          </div>
          <Gestes conge={c} rh={rh} entreprise={entreprise} />
        </li>
      ))}
    </ul>
  );
}

function Gestes({ conge: c, rh, entreprise: e }: { conge: Conge; rh: Rh; entreprise: Entreprise }) {
  const [refuse, definirRefuse] = useState(false);
  const [traitement, definirTraitement] = useState<Traitement>("payee");
  const { enCours, erreur, lancer } = useAction();
  const lien = { congeId: c.id, demandeur: c.demandeur };
  const decide = congesADecider(rh, e).includes(c);
  const direction = DIRECTION.includes(e.role);
  const sien = c.demandeur.id === e.moi?.id;
  const annulable = c.statut === "attente" ? sien : c.statut === "accorde" && (direction || (sien && c.debut > aujourdhui()));
  const solde = rh.soldes[c.demandeur.id];
  if (!decide && !annulable) return null;
  return (
    <div className="gestes">
      <Erreur texte={erreur} />
      {decide && c.nature === "paye" && solde && <p className="doux">Solde avant cette demande : {formatJours(solde.solde)}.</p>}
      {decide && !refuse && c.genre !== "conge" && (
        <Choisir
          titre="Traitement"
          nom="traitement"
          options={TRAITEMENTS}
          defaut={traitement}
          changer={(v) => definirTraitement(v as Traitement)}
        />
      )}
      {decide &&
        (refuse ? (
          <form
            className="pile"
            onSubmit={(ev) => {
              ev.preventDefault();
              const raison = String(new FormData(ev.currentTarget).get("raison"));
              void lancer(() => noter("conge.decide", { ...lien, accord: false, raison }));
            }}
          >
            <Champ titre="Motif du refus" name="raison" required pattern=".*\S.*" maxLength={300} />
            <button className="bouton" disabled={enCours}>
              Refuser
            </button>
            <button type="button" className="lien" onClick={() => definirRefuse(false)}>
              Annuler
            </button>
          </form>
        ) : (
          <div className="deux">
            <button
              className="bouton"
              disabled={enCours}
              onClick={() =>
                void lancer(() => noter("conge.decide", { ...lien, accord: true, traitement: c.genre === "conge" ? null : traitement }))
              }
            >
              Accorder
            </button>
            <button className="bouton creux" disabled={enCours} onClick={() => definirRefuse(true)}>
              Refuser
            </button>
          </div>
        ))}
      {annulable && (
        <button className="lien" disabled={enCours} onClick={() => void lancer(() => noter("conge.annule", lien))}>
          Annuler la demande
        </button>
      )}
    </div>
  );
}

function Nouvelle({ entreprise: e, rh }: { entreprise: Entreprise; rh: Rh }) {
  const pourAutrui = DIRECTION.includes(e.role);
  const [qui, definirQui] = useState<Collegue | null>(e.moi);
  const [genre, definirGenre] = useState<keyof typeof GENRES>("permission");
  const { enCours, erreur, lancer } = useAction();
  const retour = <a className="retour" href="#conges">Retour aux congés</a>;
  if (!e.moi && !(pourAutrui && e.equipe.length > 0))
    return (
      <>
        <p>Votre fiche n’est pas encore dans le personnel de cette entreprise.</p>
        {retour}
      </>
    );
  const solde = qui && rh.soldes[qui.id];
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const champ = (nom: string) => String(f.get(nom) ?? "");
        void lancer(async () => {
          if (!qui) throw new Error("Choisissez le collaborateur.");
          const nature = genre === "conge" ? (champ("nature") as NatureConge) : null;
          await noter("conge.demande", {
            congeId: nouvelId(),
            genre,
            nature,
            motif: nature ? NATURES_CONGE[nature] : champ("motif"),
            detail: champ("detail"),
            debut: champ("debut"),
            fin: genre === "permission" ? champ("debut") : champ("fin"),
            heureDebut: genre === "permission" ? champ("heureDebut") : null,
            heureFin: genre === "permission" ? champ("heureFin") : null,
            demandeur: { id: qui.id, nom: qui.nom },
            service: qui.service,
          });
          location.hash = "conges";
        });
      }}
    >
      <h1>Demande de congé ou de permission</h1>
      {pourAutrui && <ChoixCollegue titre="Collaborateur" equipe={e.equipe} choisi={qui} choisir={definirQui} />}
      <div className="onglets" role="group" aria-label="Type de demande">
        {(Object.keys(GENRES) as (keyof typeof GENRES)[]).map((g) => (
          <button key={g} type="button" aria-pressed={genre === g} onClick={() => definirGenre(g)}>
            {GENRES[g]}
          </button>
        ))}
      </div>
      <p className="doux">
        {genre === "permission"
          ? "Quelques heures dans une journée de travail."
          : genre === "absence"
            ? "Une ou plusieurs journées entières, sans congé."
            : solde
              ? `Solde de congés : ${formatJours(solde.solde)}.`
              : "Congé payé, maladie, maternité ou autre."}
      </p>
      {genre === "conge" ? (
        <Choisir titre="Nature du congé" nom="nature" options={NATURES_CONGE} />
      ) : (
        <Choisir titre="Motif" nom="motif" options={Object.fromEntries(MOTIFS_PERMISSION.map((m) => [m, m]))} />
      )}
      {genre === "permission" ? (
        <>
          <Champ titre="Date" name="debut" type="date" defaultValue={aujourdhui()} required />
          <div className="deux">
            <Champ titre="Départ" name="heureDebut" type="time" required />
            <Champ titre="Retour" name="heureFin" type="time" required />
          </div>
        </>
      ) : (
        <div className="deux">
          <Champ titre="Premier jour" name="debut" type="date" defaultValue={aujourdhui()} required />
          <Champ titre="Dernier jour" name="fin" type="date" defaultValue={aujourdhui()} required />
        </div>
      )}
      <Champ titre="Précisions (facultatif)" name="detail" maxLength={300} />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Soumettre la demande
      </button>
      {retour}
    </form>
  );
}

/** Les soldes de l'équipe. La direction reprend ici un solde connu avant Fiessou. */
function Soldes({ equipe, rh, peutReprendre }: { equipe: Collegue[]; rh: Rh; peutReprendre: boolean }) {
  const [ouvert, definirOuvert] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  return (
    <section className="pile">
      <h2>Soldes de congés</h2>
      <ul className="liste">
        {equipe.map((c) => {
          const s = rh.soldes[c.id];
          return (
            <li key={c.id}>
              <div className="pousse">
                {c.nom}
                {!s && <p className="doux">Date d’embauche à saisir dans son contrat</p>}
              </div>
              {s && <b>{formatJours(s.solde)}</b>}
              {peutReprendre && ouvert !== c.id && (
                <button className="lien" aria-label={`Reprendre le solde de ${c.nom}`} onClick={() => definirOuvert(c.id)}>
                  Reprise
                </button>
              )}
              {ouvert === c.id && (
                <form
                  className="gestes"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const f = new FormData(ev.currentTarget);
                    void lancer(async () => {
                      const jours = Number(String(f.get("jours")).replace(",", "."));
                      if (!Number.isFinite(jours)) throw new Error("Indiquez un nombre de jours, par exemple 12,5.");
                      await noter("conge.solde", {
                        personne: { id: c.id, nom: c.nom },
                        jour: String(f.get("jour")),
                        centiemes: Math.round(jours * 100),
                      });
                      definirOuvert(null);
                    });
                  }}
                >
                  <div className="deux">
                    <Champ titre="Solde, en jours" name="jours" inputMode="decimal" required />
                    <Champ titre="À la date du" name="jour" type="date" defaultValue={aujourdhui()} required />
                  </div>
                  <Erreur texte={erreur} />
                  <div className="deux">
                    <button className="bouton" disabled={enCours}>
                      Enregistrer
                    </button>
                    <button type="button" className="bouton creux" onClick={() => definirOuvert(null)}>
                      Annuler
                    </button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
