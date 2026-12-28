import { useEffect, useRef, useState } from "react";

import { aLieu, COMMERCES, ecrireFiltre, estSecteur, lireFiltre, RUBRIQUES_ANNUAIRE, SECTEURS, type Filtre, type Resultat, type Rubrique } from "@fiessou/noyau";

import { api } from "../api.ts";
import { Icone } from "../icones.tsx";
import { ChercherTexte, ChoisirLieu, ChoisirSecteur } from "./champs.tsx";
import { Attente, Cartes, Partie, useLecture } from "./commun.tsx";
import { remplacer, versRecherche } from "./navigation.ts";
import { Plan } from "./Plan.tsx";

const HEURES: [Filtre["heure"], string][] = [
  [null, "Tous"],
  ["maintenant", "Ouvert maintenant"],
  ["nuit", "Ouvert la nuit"],
];

function titreDe({ rubrique, lieu, heure }: Filtre) {
  const quoi =
    rubrique === null
      ? "Entreprises et commerces"
      : rubrique === "entreprises"
        ? "Entreprises"
        : rubrique === "commerces"
          ? "Commerces et services"
          : RUBRIQUES_ANNUAIRE[rubrique];
  return `${quoi} ${aLieu(lieu)}${heure === "nuit" ? ", la nuit" : ""}`;
}

export function Recherche({ adresse }: { adresse: string }) {
  const f = lireFiltre(new URL(adresse, location.href).searchParams);
  const [plan, montrerPlan] = useState(false);
  const lecture = useLecture(ecrireFiltre(f), () => api.annuaire.chercher(f));
  const r = lecture.donnees;
  const filtrer = (change: Partial<Filtre>) => remplacer(versRecherche({ ...f, ...change }));

  // On cherche pendant la frappe, sans interroger le serveur à chaque lettre.
  const [texte, definirTexte] = useState(f.q);
  const dernier = useRef(f.q);
  useEffect(() => {
    if (f.q !== dernier.current) definirTexte((dernier.current = f.q));
  }, [f.q]);
  useEffect(() => {
    const q = texte.trim();
    if (q === dernier.current) return;
    const attente = setTimeout(() => {
      dernier.current = q;
      filtrer({ q });
    }, 300);
    return () => clearTimeout(attente);
  });

  const groupes = [
    { nom: "Entreprises", cartes: r?.cartes.filter((c) => estSecteur(c.rubrique)) ?? [] },
    { nom: "Commerces et services", cartes: r?.cartes.filter((c) => !estSecteur(c.rubrique)) ?? [] },
  ].filter((g) => g.cartes.length > 0);
  return (
    <main className={plan ? "ann-large ann-recherche avec-plan" : "ann-large ann-recherche"}>
      <aside>
        <form role="search" className="ann-chercher serree" onSubmit={(e) => e.preventDefault()}>
          <ChercherTexte valeur={texte} changer={definirTexte} />
          <ChoisirSecteur valeur={f.rubrique} changer={(rubrique) => filtrer({ rubrique })} />
          <ChoisirLieu valeur={f.lieu} changer={(lieu) => filtrer({ lieu })} />
        </form>
        <div className="ann-heures" role="group" aria-label="Horaires">
          {HEURES.map(([heure, nom]) => (
            <button key={nom} aria-pressed={f.heure === heure} onClick={() => filtrer({ heure })}>
              {nom}
            </button>
          ))}
        </div>
        {r && <Secteurs choisi={f.rubrique} parRubrique={r.parRubrique} choisir={(rubrique) => filtrer({ rubrique })} />}
      </aside>
      <div className="ann-resultats">
        <div>
          <h1>{titreDe(f)}</h1>
          <p className="doux" role="status">
            {r && `${r.total} ${r.total > 1 ? "résultats" : "résultat"}${r.total > r.cartes.length ? `, les ${r.cartes.length} premiers sont affichés` : ""}`}
          </p>
        </div>
        <Attente lecture={lecture} />
        {r?.total === 0 && (
          <div className="ann-vide">
            <h2>Aucune adresse ne correspond</h2>
            <p>Essayez un autre mot, un autre secteur ou toute la Côte d’Ivoire.</p>
            <button className="bouton" onClick={() => remplacer(versRecherche({}))}>
              Voir tout l’annuaire
            </button>
          </div>
        )}
        {groupes.map((g) =>
          groupes.length > 1 ? (
            <Partie key={g.nom} titre={g.nom}>
              <Cartes cartes={g.cartes} />
            </Partie>
          ) : (
            <Cartes key={g.nom} cartes={g.cartes} />
          ),
        )}
      </div>
      {r && (
        <div className="ann-cote">
          <Plan parLieu={r.parLieu} lieu={f.lieu} choisir={(lieu) => filtrer({ lieu })} />
        </div>
      )}
      <button
        className="ann-basculer"
        onClick={() => {
          montrerPlan(!plan);
          scrollTo({ top: 0, behavior: "instant" });
        }}
      >
        <Icone nom={plan ? "liste" : "plan"} />
        {plan ? "Voir la liste" : "Voir le plan"}
      </button>
    </main>
  );
}

/** Sur un ordinateur, tous les secteurs sont visibles, avec le nombre de réponses. */
function Secteurs({ choisi, parRubrique, choisir }: { choisi: Filtre["rubrique"]; parRubrique: Resultat["parRubrique"]; choisir: (r: Filtre["rubrique"]) => void }) {
  const total = (de: object) => Object.keys(de).reduce((s, r) => s + (parRubrique[r as Rubrique] ?? 0), 0);
  const ligne = (cle: Filtre["rubrique"], nom: string, nombre: number) => (
    <li key={nom}>
      <button aria-pressed={choisi === cle} onClick={() => choisir(cle)}>
        {nom}
        <span>{nombre}</span>
      </button>
    </li>
  );
  const suite = (de: Record<string, string>) => Object.entries(de).map(([r, nom]) => ligne(r as Rubrique, nom, parRubrique[r as Rubrique] ?? 0));
  return (
    <ul className="ann-liste-secteurs">
      {ligne(null, "Tout l’annuaire", total(RUBRIQUES_ANNUAIRE))}
      {ligne("entreprises", "Toutes les entreprises", total(SECTEURS))}
      {suite(SECTEURS)}
      {ligne("commerces", "Tous les commerces", total(COMMERCES))}
      {suite(COMMERCES)}
    </ul>
  );
}
