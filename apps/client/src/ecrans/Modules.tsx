import type { Etat, Module } from "@fiessou/noyau";

import { Essentiel, Ligne, nombreux } from "./Essentiel.tsx";
import { TitreCarte } from "./Page.tsx";

/** Peu nombreux, les modules se lisent en liste, chacun avec son chiffre utile, sinon ce que son nom veut dire. */
export const EnCeMoment = ({ modules, resume }: { modules: Module[]; resume: Record<string, string> }) => (
  <nav className="carte" aria-label="Modules">
    <TitreCarte dessin="liste" titre="En ce moment" />
    <div className="lignes">
      {modules.map((m) => (
        <Ligne key={m.cle} cle={m.cle} adresse={`#${m.cle}`} nom={m.nom} texte={resume[m.cle] ?? m.definition} />
      ))}
    </div>
  </nav>
);

/** Nombreux, ils restent dans le menu et l'accueil ne garde que l'essentiel. */
export const ListeModules = ({
  etat,
  compteId,
  modules,
  resume,
}: {
  etat: Etat;
  compteId: string;
  modules: Module[];
  resume: Record<string, string>;
}) =>
  nombreux(etat.entreprise!) ? <Essentiel etat={etat} compteId={compteId} /> : <EnCeMoment modules={modules} resume={resume} />;

/** Chaque écran explique son propre terme : on apprend le métier en travaillant. */
export const Definition = ({ module: m }: { module: Module | undefined }) =>
  m && (
    <details className="definition">
      <summary>{m.nom} : que veut dire ce terme ?</summary>
      <p>{m.definition}</p>
    </details>
  );
