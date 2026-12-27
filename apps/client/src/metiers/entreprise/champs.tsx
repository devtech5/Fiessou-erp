import { useState } from "react";

import {
  formaterF,
  jourCourt,
  modulesPour,
  nomComplet,
  nomDeFiche,
  registreDe,
  texteDe,
  vide,
  type ChampRegistre,
  type Collegue,
  type Entreprise,
  type Etat,
  type Fiche,
  type Ligne,
  type Point,
  type ValeurFiche,
  type Valeurs,
} from "@fiessou/noyau";

import { entier } from "../../outils.tsx";
import { aujourdhui, Champ, somme } from "./commun.tsx";

type Quelquun = { id: string; nom: string };
export const lien = (v: ValeurFiche | undefined) => (v && typeof v === "object" && "id" in v ? (v as Quelquun) : null);
export const collegues = (e: Entreprise): Collegue[] =>
  e.moi && !e.equipe.some((c) => c.id === e.moi!.id) ? [e.moi, ...e.equipe] : e.equipe;

/** Une valeur telle qu'on la lit : montant en francs, date en clair. */
export function affiche(c: ChampRegistre, v: Valeurs): string {
  const x = v[c.cle];
  if (vide(x)) return "";
  if (c.genre === "montant") return formaterF(x as number);
  if (c.genre === "date") return jourCourt(x as string);
  if (c.genre === "nombre") return (x as number).toLocaleString("fr-FR");
  return texteDe(c, v);
}

/** Un champ qui désigne une fiche d'un module fermé ne se montre pas. */
export const champsOuverts = (e: Entreprise, champs: ChampRegistre[]) => {
  const ouverts = new Set(modulesPour(e).map((m) => m.cle));
  return champs.filter((c) => c.genre !== "fiche" || c.requis || ouverts.has(registreDe(c.registre!)!.module));
};

export function valeursDeDepart(champs: ChampRegistre[], e: Entreprise, connues: Valeurs): Valeurs {
  const v: Valeurs = {};
  for (const c of champs) {
    if (connues[c.cle] !== undefined) v[c.cle] = connues[c.cle]!;
    else if (c.genre === "choix") v[c.cle] = Object.keys(c.options!)[0]!;
    else if (c.genre === "date" && c.requis) v[c.cle] = aujourdhui();
    else if (c.genre === "personne" && e.moi && e.equipe.length === 0) v[c.cle] = { id: e.moi.id, nom: e.moi.nom };
    else if (c.genre === "oui") v[c.cle] = false;
    else if (c.genre === "lignes") v[c.cle] = [LIGNE];
    else v[c.cle] = null;
  }
  return v;
}

/** Range la saisie : textes nettoyés, lignes vides retirées, numéros mis en forme. */
export function rangerValeurs(champs: ChampRegistre[], v: Valeurs): Valeurs {
  return Object.fromEntries(
    champs.map((c): [string, ValeurFiche] => {
      const x = v[c.cle] ?? null;
      if (c.genre === "points") return [c.cle, ((x ?? []) as Point[]).filter((p) => p.texte.trim())];
      if (c.genre === "lignes") return [c.cle, ((x ?? []) as Ligne[]).filter((l) => l.nom.trim() && l.quantite > 0)];
      return [c.cle, typeof x === "string" ? x.trim() : x];
    }),
  );
}

interface Props {
  champ: ChampRegistre;
  valeur: ValeurFiche;
  valeurs: Valeurs;
  changer: (v: ValeurFiche) => void;
  etat: Etat;
}

export function Saisie({ champ: c, valeur, valeurs, changer, etat }: Props) {
  const titre = c.requis || c.genre === "oui" || c.genre === "choix" ? c.nom : `${c.nom} (facultatif)`;
  const e = etat.entreprise!;
  const commun = { titre, required: c.requis, placeholder: c.exemple };
  switch (c.genre) {
    case "texte":
      return <Champ {...commun} maxLength={300} value={(valeur as string) ?? ""} onChange={(x) => changer(x.target.value)} />;
    case "lien":
      return (
        <Champ
          {...commun}
          type="url"
          pattern="https://\S+"
          title="Une adresse qui commence par https://"
          maxLength={500}
          value={(valeur as string) ?? ""}
          onChange={(x) => changer(x.target.value || null)}
        />
      );
    case "telephone":
      return <Champ {...commun} type="tel" value={(valeur as string) ?? ""} onChange={(x) => changer(x.target.value)} />;
    case "date":
      return <Champ {...commun} type="date" value={(valeur as string) ?? ""} onChange={(x) => changer(x.target.value || null)} />;
    case "heure":
      return <Champ {...commun} type="time" value={(valeur as string) ?? ""} onChange={(x) => changer(x.target.value || null)} />;
    case "nombre":
    case "montant":
      return (
        <Champ
          {...commun}
          titre={c.genre === "montant" ? `${titre}, en F` : titre}
          inputMode="numeric"
          value={valeur === null ? "" : (valeur as number).toLocaleString("fr-FR")}
          onChange={(x) => changer(/\d/.test(x.target.value) ? entier(x.target.value) : null)}
        />
      );
    case "long":
      return (
        <label className="champ">
          {titre}
          <textarea
            rows={5}
            maxLength={6000}
            required={c.requis}
            value={(valeur as string) ?? ""}
            onChange={(x) => changer(x.target.value)}
          />
        </label>
      );
    case "oui":
      return (
        <label className="option">
          <input type="checkbox" checked={Boolean(valeur)} onChange={(x) => changer(x.target.checked)} />
          {titre}
        </label>
      );
    case "choix":
      return (
        <label className="champ">
          {titre}
          <select value={valeur as string} onChange={(x) => changer(x.target.value)}>
            {Object.entries(c.options!).map(([cle, nom]) => (
              <option key={cle} value={cle}>
                {nom}
              </option>
            ))}
          </select>
        </label>
      );
    case "personne":
      return <Liste c={c} titre={titre} choix={collegues(e)} valeur={valeur} changer={changer} vide="Ajoutez d’abord votre personnel." />;
    case "client":
      return etat.clients.length === 0 && !valeur ? null : (
        <Liste c={c} titre={titre} choix={etat.clients} valeur={valeur} changer={changer} vide="" />
      );
    case "fiche": {
      const choix = etat.fiches.filter((f) => f.registre === c.registre).map((f) => ({ id: f.id, nom: nomDeFiche(f) }));
      const cible = registreDe(c.registre!)!;
      if (choix.length === 0 && !c.requis && !valeur) return null;
      return (
        <Liste c={c} titre={titre} choix={choix} valeur={valeur} changer={changer} vide={`Rien dans « ${cible.nom} » pour le moment.`} />
      );
    }
    case "personnes": {
      const choisis = (valeur ?? []) as Quelquun[];
      return (
        <fieldset className="serre">
          <legend>{titre}</legend>
          {collegues(e).map((p) => (
            <label key={p.id} className="option">
              <input
                type="checkbox"
                checked={choisis.some((x) => x.id === p.id)}
                onChange={(x) => changer(x.target.checked ? [...choisis, { id: p.id, nom: p.nom }] : choisis.filter((y) => y.id !== p.id))}
              />
              {p.nom}, {p.poste}
            </label>
          ))}
        </fieldset>
      );
    }
    case "points":
      return <Points titre={titre} points={(valeur ?? []) as Point[]} requis={c.requis} changer={changer} />;
    case "lignes":
      return <LignesArticles etat={etat} lignes={(valeur ?? []) as Ligne[]} changer={changer} />;
    case "reponses": {
      const enquete = etat.fiches.find((f) => f.id === lien(valeurs.enquete)?.id);
      const questions = (enquete?.valeurs.questions ?? []) as Point[];
      const reponses = (valeur ?? []) as string[];
      return questions.map((q, i) => (
        <Champ
          key={q.texte}
          titre={q.texte}
          maxLength={2000}
          value={reponses[i] ?? ""}
          onChange={(x) => changer(questions.map((_, j) => (i === j ? x.target.value : (reponses[j] ?? ""))))}
        />
      ));
    }
  }
}

function Liste({
  c,
  titre,
  choix,
  valeur,
  changer,
  vide: rien,
}: {
  c: ChampRegistre;
  titre: string;
  choix: readonly Quelquun[];
  valeur: ValeurFiche;
  changer: (v: ValeurFiche) => void;
  vide: string;
}) {
  const actuel = lien(valeur);
  // Une personne partie ou une fiche retirée reste affichée là où elle était.
  const tous = actuel && !choix.some((x) => x.id === actuel.id) ? [actuel, ...choix] : choix;
  return (
    <label className="champ">
      {titre}
      <select
        value={actuel?.id ?? ""}
        required={c.requis}
        onChange={(x) => {
          const p = tous.find((y) => y.id === x.target.value);
          changer(p ? { id: p.id, nom: p.nom } : null);
        }}
      >
        <option value="">Choisir</option>
        {tous.map((x) => (
          <option key={x.id} value={x.id}>
            {x.nom}
          </option>
        ))}
      </select>
      {tous.length === 0 && rien && <span className="doux">{rien}</span>}
    </label>
  );
}

/** Une ligne par point. Un point déjà coché le reste si son texte ne change pas. */
function Points({
  titre,
  points,
  requis,
  changer,
}: {
  titre: string;
  points: Point[];
  requis?: boolean;
  changer: (v: ValeurFiche) => void;
}) {
  const [texte, definirTexte] = useState(points.map((p) => p.texte).join("\n"));
  return (
    <label className="champ">
      {titre}, un par ligne
      <textarea
        rows={4}
        required={requis}
        value={texte}
        onChange={(e) => {
          definirTexte(e.target.value);
          const lignes = e.target.value.split("\n").map((l) => l.trim().slice(0, 160));
          changer(lignes.filter(Boolean).map((t) => ({ texte: t, fait: points.some((p) => p.fait && p.texte === t) })));
        }}
      />
    </label>
  );
}

const LIGNE: Ligne = { articleId: null, nom: "", prix: 0, quantite: 1 };
function LignesArticles({ etat, lignes, changer }: { etat: Etat; lignes: Ligne[]; changer: (v: ValeurFiche) => void }) {
  const modifier = (i: number, partie: Partial<Ligne>) => changer(lignes.map((l, j) => (i === j ? { ...l, ...partie } : l)));
  return (
    <section className="pile">
      <h2>Articles</h2>
      <datalist id="articles-achat">
        {etat.articles.map((a) => (
          <option key={a.id} value={nomComplet(a)} />
        ))}
      </datalist>
      {lignes.map((l, i) => (
        <fieldset key={i} className="carte pile">
          <Champ
            titre={`Désignation ${i + 1}`}
            list="articles-achat"
            maxLength={160}
            value={l.nom}
            onChange={(e) =>
              // Un article connu entrera dans le stock à la réception.
              modifier(i, { nom: e.target.value, articleId: etat.articles.find((a) => nomComplet(a) === e.target.value)?.id ?? null })
            }
          />
          <div className="deux">
            <Champ
              titre="Quantité"
              inputMode="numeric"
              value={l.quantite || ""}
              onChange={(e) => modifier(i, { quantite: entier(e.target.value) })}
            />
            <Champ
              titre="Prix d’achat HT, en F"
              inputMode="numeric"
              value={l.prix || ""}
              onChange={(e) => modifier(i, { prix: entier(e.target.value) })}
            />
          </div>
          {lignes.length > 1 && (
            <button type="button" className="lien" onClick={() => changer(lignes.filter((_, j) => j !== i))}>
              Retirer la ligne
            </button>
          )}
        </fieldset>
      ))}
      <button type="button" className="bouton creux" onClick={() => changer([...lignes, LIGNE])}>
        Ajouter une ligne
      </button>
      <p className="entre">
        Total HT <b>{formaterF(somme(lignes.map((l) => ({ montant: l.prix * l.quantite }))))}</b>
      </p>
    </section>
  );
}

export const estOuvert = (e: Entreprise, f: Pick<Fiche, "registre">) =>
  modulesPour(e).some((m) => m.cle === registreDe(f.registre)!.module);
