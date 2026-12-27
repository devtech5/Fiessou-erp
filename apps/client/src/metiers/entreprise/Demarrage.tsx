import { useState } from "react";

import {
  decoderTexte,
  formaterF,
  IMPORTS,
  LIGNES_IMPORT_MAX,
  modulesPour,
  nomComplet,
  nomDeFiche,
  preparerImport,
  type Import,
  type Reprise,
} from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { Erreur, telechargerCsv, useAction, type PropsEcran } from "../../outils.tsx";
import { PasOuvert, pluriel } from "./commun.tsx";

/** L'import de l'existant : un modèle à remplir dans Excel, un contrôle, puis tout entre d'un coup. */
export function Demarrage({ etat }: PropsEcran) {
  const e = etat.entreprise!;
  const ouverts = new Set(modulesPour(e).map((m) => m.cle));
  const genres = (Object.keys(IMPORTS) as Import[]).filter((g) => ouverts.has(g === "fournisseurs" ? "achats" : g));
  const [genre, definirGenre] = useState<Import>(genres[0] ?? "clients");
  const [lecture, definirLecture] = useState<{ nom: string; reprise: Reprise } | null>(null);
  const [fini, definirFini] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  if (!ouverts.has("demarrage")) return <PasOuvert />;
  const { nom, colonnes, modele } = IMPORTS[genre];

  const presents = () => ({
    noms:
      genre === "clients"
        ? etat.clients.map((c) => c.nom)
        : genre === "articles"
          ? etat.articles.flatMap((a) => [a.nom, nomComplet(a)])
          : etat.fiches.filter((f) => f.registre === "fournisseurs").map(nomDeFiche),
    telephones: etat.clients.flatMap((c) => c.telephone ?? []),
    par: e.moi && { id: e.moi.id, nom: e.moi.nom },
  });
  const r = lecture?.reprise;
  const creances = r?.operations.reduce((s, o) => s + (o.type === "credit.repris" ? o.corps.montant : 0), 0) ?? 0;
  return (
    <>
      <h1>Démarrage</h1>
      <p>Reprenez ce que vous avez déjà, sans tout ressaisir.</p>
      <nav className="pastilles" aria-label="Que voulez-vous reprendre ?">
        {genres.map((g) => (
          <button
            key={g}
            aria-pressed={g === genre}
            onClick={() => {
              definirGenre(g);
              definirLecture(null);
              definirFini(null);
            }}
          >
            {IMPORTS[g].nom}
          </button>
        ))}
      </nav>
      <section className="carte pile">
        <h2>1. Remplissez le modèle</h2>
        <p>
          Une ligne par {genre === "clients" ? "client" : genre === "articles" ? "article" : "fournisseur"}, {LIGNES_IMPORT_MAX} au plus.
          Colonnes : {colonnes.replaceAll(" ; ", ", ")}.{genre === "clients" && " Le solde est ce que le client vous doit déjà."}
        </p>
        <button
          className="bouton creux"
          onClick={() =>
            telechargerCsv(
              `modele-${genre}`,
              `\uFEFF${modele.map((l) => l.map((x) => `"${x.replaceAll('"', '""')}"`).join(";")).join("\r\n")}`,
            )
          }
        >
          Télécharger le modèle
        </button>
      </section>
      <section className="carte pile">
        <h2>2. Choisissez votre fichier</h2>
        <p>Dans Excel : Enregistrer sous, puis « CSV (séparateur : point-virgule) ».</p>
        <label className="bouton creux">
          {lecture ? "Choisir un autre fichier" : "Choisir le fichier"}
          <input
            className="cache"
            type="file"
            accept=".csv,.txt,text/csv"
            disabled={enCours}
            onChange={(ev) => {
              const f = ev.target.files?.[0];
              ev.target.value = "";
              definirFini(null);
              if (f)
                void lancer(async () => {
                  if (/\.xlsx?$/i.test(f.name)) throw new Error("Enregistrez d’abord ce classeur au format CSV depuis Excel.");
                  if (f.size > 2 * 1024 * 1024) throw new Error("Ce fichier dépasse 2 Mo.");
                  definirLecture({ nom: f.name, reprise: preparerImport(genre, decoderTexte(await f.arrayBuffer()), presents()) });
                });
            }}
          />
        </label>
        <Erreur texte={erreur} />
      </section>
      {r && (
        <section className="carte pile">
          <h2>3. Vérifiez</h2>
          <ul className="somme">
            <li>
              Fichier <b>{lecture!.nom}</b>
            </li>
            <li>
              {nom} à ajouter <b>{r.lues}</b>
            </li>
            {creances > 0 && (
              <li>
                Créances reprises <b>{formaterF(creances)}</b>
              </li>
            )}
            {r.connus.length > 0 && (
              <li>
                Déjà dans Fiessou, laissés de côté <b>{r.connus.length}</b>
              </li>
            )}
          </ul>
          {r.anomalies.length > 0 ? (
            <div className="message">
              <p>{pluriel(r.anomalies.length, "ligne")} à corriger. Rien n’entrera avant.</p>
              <ul>
                {r.anomalies.slice(0, 20).map((a, i) => (
                  <li key={i}>
                    Ligne {a.ligne} : {a.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            r.lues > 0 && (
              <button
                className="bouton large"
                disabled={enCours}
                onClick={() =>
                  void lancer(async () => {
                    await noterTout(r.operations);
                    definirFini(`Import terminé : ${pluriel(r.lues, "fiche")}.`);
                    definirLecture(null);
                  })
                }
              >
                {enCours ? "Import en cours…" : `Importer ${pluriel(r.lues, "fiche")}`}
              </button>
            )
          )}
        </section>
      )}
      {fini && (
        <p className="message bien" role="status">
          {fini} <a href={`#${genre === "fournisseurs" ? "achats-liste.fournisseurs" : genre}`}>Voir la liste</a>
        </p>
      )}
    </>
  );
}
