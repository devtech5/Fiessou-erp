import { parGroupe, type Module } from "@fiessou/noyau";

import { DESSINS_GROUPES, Icone, IconeModule } from "../icones.tsx";

/**
 * Les modules d'un accueil. Peu nombreux, chacun montre son chiffre utile,
 * sinon ce que son nom veut dire. Nombreux, ils se rangent par familles ; sur
 * téléphone, le menu les montre déjà ainsi.
 */
export function ListeModules({ modules, resume }: { modules: Module[]; resume: Record<string, string> }) {
  const groupes = parGroupe(modules);
  if (groupes[0]?.groupe)
    return (
      <nav className="familles" aria-label="Modules">
        {groupes.map(({ groupe, modules: liste }) => (
          <section key={groupe} className="carte">
            <h2>
              <Icone nom={DESSINS_GROUPES[groupe!]} />
              {groupe}
            </h2>
            <div className="tuiles">
              {liste.map((m) => (
                <a key={m.cle} href={`#${m.cle}`} title={m.definition}>
                  <IconeModule cle={m.cle} />
                  {m.nom}
                  {resume[m.cle] && <span className="doux">{resume[m.cle]}</span>}
                </a>
              ))}
            </div>
          </section>
        ))}
      </nav>
    );
  return (
    <nav className="gros" aria-label="Modules">
      {modules.map((m) => (
        <a key={m.cle} href={`#${m.cle}`} className="module">
          <IconeModule cle={m.cle} />
          <span>
            <strong>{m.nom}</strong>
            <span className="doux">{resume[m.cle] ?? m.definition}</span>
          </span>
        </a>
      ))}
    </nav>
  );
}

/** Chaque écran explique son propre terme : on apprend le métier en travaillant. */
export const Definition = ({ module: m }: { module: Module | undefined }) =>
  m && (
    <details className="definition">
      <summary>{m.nom} : que veut dire ce terme ?</summary>
      <p>{m.definition}</p>
    </details>
  );
