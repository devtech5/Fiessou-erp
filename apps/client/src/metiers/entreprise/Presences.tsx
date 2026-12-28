import { useState } from "react";

import {
  ajouterJours,
  etatDuJour,
  feriesDe,
  finDeMois,
  formatDuree,
  heureDe,
  jourLong,
  joursEntre,
  libelleMois,
  moisDe,
  moisVoisin,
  type Collegue,
  type Entreprise,
  type EtatJour,
  type Paie,
  type ReglagesPresences,
  type Rh,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, Choisir, Feuille, PasOuvert, Periode } from "./commun.tsx";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const DIRECTION = ["proprietaire", "gerant"];

const contratDe = (paie: Paie | null, id: string) => paie?.contrats.find((c) => c.personne.id === id) ?? null;
export const etatDe = (rh: Rh, paie: Paie | null, id: string, jour: string) =>
  etatDuJour(
    rh,
    id,
    jour,
    { jour: aujourdhui(), heure: heureDe(Date.now()) },
    feriesDe(rh.reglages, [Number(jour.slice(0, 4))]),
    contratDe(paie, id),
  );

function texteEtat(e: EtatJour): string {
  switch (e.etat) {
    case "present":
      return `${e.arrivee ? `Arrivée ${e.arrivee}` : "Arrivée non pointée"}${e.depart ? `, départ ${e.depart}` : ""}`;
    case "conge":
    case "ferie":
      return e.libelle;
    case "repos":
      return "Repos";
    case "absent":
      return "Absent";
    case "avenir":
      return "Pas encore pointé";
    case "hors_contrat":
      return "Hors contrat";
  }
}

/** Chacun pointe sa présence ; la direction et le gardien voient l'équipe. */
export function Presences({ etat, argument }: PropsEcran) {
  const { rh, entreprise: e, paie } = etat;
  if (!rh || !e) return <PasOuvert />;
  const direction = DIRECTION.includes(e.role);
  if (argument === "horaires" && direction) return <Horaires reglages={rh.reglages} />;
  if (argument === "registre" && e.role !== "gardien" && e.equipe.length > 0) return <Registre rh={rh} entreprise={e} paie={paie} />;
  return (
    <>
      <h1>Présences</h1>
      {e.moi && <MonPointage rh={rh} moi={e.moi} />}
      {e.equipe.length > 0 && <Equipe rh={rh} entreprise={e} paie={paie} />}
      {e.role !== "gardien" && e.equipe.length > 0 && (
        <ul className="liste liens">
          <li>
            <a href="#presences-registre">Registre du mois</a>
          </li>
          {direction && (
            <li>
              <a href="#presences-horaires">Horaires et jours fériés</a>
            </li>
          )}
        </ul>
      )}
    </>
  );
}

/** L'arrivée, puis le départ : un seul bouton à la fois. */
export function MonPointage({ rh, moi }: { rh: Rh; moi: Collegue }) {
  const { enCours, erreur, lancer } = useAction();
  const p = rh.presences.find((x) => x.personneId === moi.id && x.jour === aujourdhui());
  const sens = p?.arrivee ? "depart" : "arrivee";
  return (
    <section className="carte pile">
      <div className="serre">
        <h2>Ma présence aujourd’hui</h2>
        <p>
          {p?.arrivee ? `Arrivée à ${p.arrivee}` : "Arrivée non pointée"}
          {p?.depart && `, départ à ${p.depart}`}.
        </p>
      </div>
      <Erreur texte={erreur} />
      <button
        className={p?.depart ? "bouton creux large" : "bouton large"}
        disabled={enCours}
        onClick={() => void lancer(() => noter("presence.notee", { personne: { id: moi.id, nom: moi.nom }, sens }))}
      >
        {sens === "arrivee" ? "Pointer mon arrivée" : p?.depart ? "Corriger mon départ à maintenant" : "Pointer mon départ"}
      </button>
    </section>
  );
}

function Equipe({ rh, entreprise: e, paie }: { rh: Rh; entreprise: Entreprise; paie: Paie | null }) {
  const [jour, definirJour] = useState(aujourdhui);
  const [corrige, definirCorrige] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const jourMeme = jour === aujourdhui();
  const direction = DIRECTION.includes(e.role);
  const pointe = jourMeme && (direction || e.role === "gardien");
  const equipe = e.equipe.map((c) => ({ c, etat: etatDe(rh, paie, c.id, jour) }));
  const presents = equipe.filter((x) => x.etat.etat === "present").length;
  return (
    <section className="pile">
      <Periode
        titre={jourMeme ? "Aujourd’hui" : jourLong(jour)}
        avant={() => definirJour(ajouterJours(jour, -1))}
        apres={jourMeme ? null : () => definirJour(ajouterJours(jour, 1))}
      />
      <p>
        {presents} présent{presents > 1 ? "s" : ""} sur {equipe.length}.
      </p>
      <Erreur texte={erreur} />
      <ul className="liste">
        {equipe.map(({ c, etat }) => {
          const sens = etat.etat === "present" && etat.arrivee ? (etat.depart ? null : "depart") : "arrivee";
          return (
            <li key={c.id}>
              <div className="pousse">
                {c.nom}
                <p className="doux">{texteEtat(etat)}</p>
              </div>
              {etat.etat === "present" && etat.retard > 0 && <span className="etat attente">Retard {formatDuree(etat.retard)}</span>}
              {etat.etat === "absent" && <span className="etat attente">Absent</span>}
              {pointe && sens && (
                <button
                  className="bouton creux"
                  disabled={enCours}
                  aria-label={`${sens === "arrivee" ? "Pointer l’arrivée" : "Pointer le départ"} de ${c.nom}`}
                  onClick={() => void lancer(() => noter("presence.notee", { personne: { id: c.id, nom: c.nom }, sens }))}
                >
                  {sens === "arrivee" ? "Arrivée" : "Départ"}
                </button>
              )}
              {direction && corrige !== c.id && (
                <button className="lien" aria-label={`Rectifier les heures de ${c.nom}`} onClick={() => definirCorrige(c.id)}>
                  Rectifier
                </button>
              )}
              {corrige === c.id && <Rectifier personne={c} jour={jour} fermer={() => definirCorrige(null)} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Rectifier({ personne, jour, fermer }: { personne: Collegue; jour: string; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="gestes"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        void lancer(async () => {
          await noter("presence.notee", {
            personne: { id: personne.id, nom: personne.nom },
            sens: f.get("sens") as "arrivee" | "depart",
            correction: { jour, heure: String(f.get("heure")), motif: String(f.get("motif")) },
          });
          fermer();
        });
      }}
    >
      <div className="deux">
        <Choisir titre="Pointage" nom="sens" options={{ arrivee: "Arrivée", depart: "Départ" }} />
        <Champ titre="Heure" name="heure" type="time" required />
      </div>
      <Champ titre="Motif" name="motif" required pattern=".*\S.*" maxLength={300} placeholder="Oubli de pointage" />
      <Erreur texte={erreur} />
      <div className="deux">
        <button className="bouton" disabled={enCours}>
          Enregistrer
        </button>
        <button type="button" className="bouton creux" onClick={fermer}>
          Annuler
        </button>
      </div>
    </form>
  );
}

/** Présences, retards et absences du mois, à lire ou à imprimer. */
function Registre({ rh, entreprise: e, paie }: { rh: Rh; entreprise: Entreprise; paie: Paie | null }) {
  const [mois, definirMois] = useState(() => moisDe(aujourdhui()));
  const fin = finDeMois(mois) < aujourdhui() ? finDeMois(mois) : aujourdhui();
  const jours = joursEntre(`${mois}-01`, fin);
  const lignes = e.equipe.map((c) => {
    const etats = jours.map((j) => etatDe(rh, paie, c.id, j));
    const compte = (f: (x: EtatJour) => boolean) => etats.filter(f).length;
    return {
      c,
      present: compte((x) => x.etat === "present"),
      retard: compte((x) => x.etat === "present" && x.retard > 0),
      absent: compte((x) => x.etat === "absent"),
      conge: compte((x) => x.etat === "conge"),
    };
  });
  const tableau = (
    <table className="tableau">
      <thead>
        <tr>
          <th>Collaborateur</th>
          <th>Présences</th>
          <th>Retards</th>
          <th>Absences</th>
          <th>Congés</th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l) => (
          <tr key={l.c.id}>
            <td>{l.c.nom}</td>
            <td>{l.present}</td>
            <td>{l.retard}</td>
            <td>{l.absent}</td>
            <td>{l.conge}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      <h1>Registre des présences</h1>
      <Periode
        titre={libelleMois(mois)}
        avant={() => definirMois(moisVoisin(mois, -1))}
        apres={mois === moisDe(aujourdhui()) ? null : () => definirMois(moisVoisin(mois, 1))}
      />
      <div className="defile">{tableau}</div>
      <p className="doux">En nombre de jours, du 1er au {jourLong(fin)}.</p>
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer le registre
      </button>
      <Feuille entreprise={e} titre={`Registre des présences, ${libelleMois(mois)}`}>
        {tableau}
      </Feuille>
      <a className="retour" href="#presences">Retour aux présences</a>
    </>
  );
}

function Horaires({ reglages: r }: { reglages: ReglagesPresences }) {
  const [feries, definirFeries] = useState(r.feries);
  const [fait, definirFait] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        void lancer(async () => {
          const joursTravailles = f.getAll("jours").map(Number);
          if (joursTravailles.length === 0) throw new Error("Choisissez au moins un jour travaillé.");
          const [jour, libelle] = [String(f.get("jour")), String(f.get("libelle")).trim()];
          if (Boolean(jour) !== Boolean(libelle)) throw new Error("Pour ajouter un jour férié, donnez la date et le nom.");
          const tous = jour ? [...feries.filter((x) => x.jour !== jour), { jour, libelle }] : feries;
          await noter("reglages.presences", {
            ...r,
            arrivee: String(f.get("arrivee")),
            depart: String(f.get("depart")),
            tolerance: entier(f.get("tolerance")),
            joursTravailles,
            feries: tous.sort((a, b) => a.jour.localeCompare(b.jour)),
          });
          definirFeries(tous);
          definirFait(true);
        });
      }}
      onChange={() => definirFait(false)}
    >
      <h1>Horaires et jours fériés</h1>
      <div className="deux">
        <Champ titre="Arrivée" name="arrivee" type="time" defaultValue={r.arrivee} required />
        <Champ titre="Départ" name="depart" type="time" defaultValue={r.depart} required />
      </div>
      <Champ titre="Tolérance de retard, en minutes" name="tolerance" inputMode="numeric" defaultValue={r.tolerance} required />
      <fieldset>
        <legend>
          <h2>Jours travaillés</h2>
        </legend>
        {JOURS.map((j, i) => (
          <label key={j} className="option">
            <input type="checkbox" name="jours" value={i + 1} defaultChecked={r.joursTravailles.includes(i + 1)} />
            {j}
          </label>
        ))}
      </fieldset>
      <section className="pile">
        <div className="serre">
          <h2>Jours fériés</h2>
          <p className="doux">
            Les fêtes à date fixe et celles calées sur Pâques sont déjà comptées. Ajoutez les fêtes musulmanes quand leur date est annoncée.
          </p>
        </div>
        {feries.length > 0 && (
          <ul className="liste">
            {feries.map((x) => (
              <li key={x.jour}>
                <span className="pousse">
                  {x.libelle}, {jourLong(x.jour)}
                </span>
                <button
                  type="button"
                  className="lien"
                  aria-label={`Retirer ${x.libelle}`}
                  onClick={() => definirFeries(feries.filter((y) => y !== x))}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="deux">
          <Champ titre="Date" name="jour" type="date" />
          <Champ titre="Nom de la fête" name="libelle" maxLength={160} placeholder="Tabaski" />
        </div>
      </section>
      <Erreur texte={erreur} />
      {fait && (
        <p className="message bien" role="status">
          Horaires enregistrés.
        </p>
      )}
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <a className="retour" href="#presences">Retour aux présences</a>
    </form>
  );
}
