import type { Depot } from "@fiessou/noyau";

import type { Demande } from "./ouvrier.ts";

/** Le dépôt, vu depuis l'écran. Seul fichier à changer pour Capacitor et Electron. */
export type DepotDistant = Pick<
  Depot,
  | "ajouter"
  | "ajouterTout"
  | "ticket"
  | "etat"
  | "definirEntreprise"
  | "deconnecter"
  | "enAttente"
  | "preparerEnvoi"
  | "integrer"
  | "nommer"
  | "journal"
  | "transactions"
  | "photo"
  | "photoFiche"
  | "activites"
  | "avance"
  | "comptabilite"
>;

export interface Stockage {
  /** Échoue si l'appareil ne peut pas garder de données. */
  pret(): Promise<void>;
  depot(activite: string): DepotDistant;
}

export function ouvrirStockage(): Stockage {
  const ouvrier = new Worker(new URL("./ouvrier.ts", import.meta.url), { type: "module" });
  const attentes = new Map<number, { ok: (v: unknown) => void; ko: (e: Error) => void }>();
  let numero = 0;
  ouvrier.onmessage = ({ data }) => {
    const attente = attentes.get(data.numero);
    attentes.delete(data.numero);
    if (data.erreur) attente?.ko(Object.assign(new Error(data.erreur.message), { name: data.erreur.nom }));
    else attente?.ok(data.resultat);
  };
  ouvrier.onerror = (e) => {
    for (const a of attentes.values()) a.ko(new Error(e.message));
    attentes.clear();
  };
  const demander = (activite: string | null, methode: string, args: unknown[]) =>
    new Promise<unknown>((ok, ko) => {
      attentes.set(++numero, { ok, ko });
      ouvrier.postMessage({ numero, activite, methode, args } satisfies Demande);
    });
  return {
    pret: async () => void (await demander(null, "", [])),
    depot: (activite) =>
      new Proxy({} as DepotDistant, {
        get:
          (_, methode: string) =>
          (...args: unknown[]) =>
            demander(activite, methode, args),
      }),
  };
}
