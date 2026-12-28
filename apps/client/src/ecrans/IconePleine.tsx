import { ICONES_PLEINES } from "../icones-pleines.ts";

/** Le dessin vient de l'application elle-même, jamais d'une saisie. */
export const IconePleine = ({ cle }: { cle: string }) => (
  <svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES_PLEINES[cle] ?? ICONES_PLEINES.dossiers! }} />
);
