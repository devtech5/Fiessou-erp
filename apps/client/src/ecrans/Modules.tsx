import type { Etat, Module } from "@fiessou/noyau";

import { IconeModule } from "../icones.tsx";
import { Essentiel, nombreux } from "./Essentiel.tsx";

/**
 * Les modules d'un accueil. Peu nombreux, chacun montre son chiffre utile,
 * sinon ce que son nom veut dire. Nombreux, ils restent dans le menu et
 * l'accueil ne garde que l'essentiel.
 */
export function ListeModules({ etat, compteId, modules, resume }: { etat: Etat; compteId: string; modules: Module[]; resume: Record<string, string> }) {
  if (nombreux(etat.entreprise!)) return <Essentiel etat={etat} compteId={compteId} modules={modules} />;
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
