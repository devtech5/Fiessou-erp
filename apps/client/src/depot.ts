import type { Depot } from "@fiessou/noyau";

/** Le dépôt, vu depuis l'écran. Seul fichier à changer pour Capacitor et Electron. */
export type DepotDistant = Pick<
  Depot,
  "ajouter" | "etat" | "definirProfil" | "deconnecter" | "enAttente" | "preparerEnvoi" | "integrer" | "nommerAppareil"
>;

export function ouvrirDepot(): DepotDistant {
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
  return new Proxy({} as DepotDistant, {
    get: (_, methode: string) => (...args: unknown[]) =>
      new Promise((ok, ko) => {
        attentes.set(++numero, { ok, ko });
        ouvrier.postMessage({ numero, methode, args });
      }),
  });
}
