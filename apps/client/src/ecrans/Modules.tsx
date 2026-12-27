import { parGroupe, type Module } from "@fiessou/noyau";

import { IconeModule } from "../icones.tsx";

/** Les modules d'un accueil, chacun avec son chiffre utile, sinon ce que son nom veut dire. */
export const ListeModules = ({ modules, resume }: { modules: Module[]; resume: Record<string, string> }) =>
  parGroupe(modules).map(({ groupe, modules: liste }) => (
    <nav key={groupe} className="pile" aria-label={groupe ?? "Modules"}>
      {groupe && <h2>{groupe}</h2>}
      <div className="gros">
        {liste.map((m) => (
          <a key={m.cle} href={`#${m.cle}`} className="module">
            <IconeModule cle={m.cle} />
            <span>
              <strong>{m.nom}</strong>
              <span className="doux">{resume[m.cle] ?? m.definition}</span>
            </span>
          </a>
        ))}
      </div>
    </nav>
  ));

/** Chaque écran explique son propre terme : on apprend le métier en travaillant. */
export const Definition = ({ module: m }: { module: Module | undefined }) =>
  m && (
    <details className="definition">
      <summary>{m.nom} : que veut dire ce terme ?</summary>
      <p>{m.definition}</p>
    </details>
  );
