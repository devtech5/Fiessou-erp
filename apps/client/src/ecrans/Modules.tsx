import type { Module } from "@fiessou/noyau";

/** Chaque écran explique son propre terme : on apprend le métier en travaillant. */
export const Definition = ({ module: m }: { module: Module | undefined }) =>
  m && (
    <details className="definition">
      <summary>{m.nom} : que veut dire ce terme ?</summary>
      <p>{m.definition}</p>
    </details>
  );
