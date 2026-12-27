/// <reference lib="webworker" />
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

import { Depot, type Base, type Valeur } from "@fiessou/noyau";

/**
 * SQLite tourne ici, à l'écart de l'écran. Les fichiers vivent dans le stockage
 * privé du navigateur (OPFS) : ils restent après la fermeture et sans réseau.
 * Chaque activité a son propre fichier : leurs données ne se croisent jamais.
 */
const reserve = sqlite3InitModule().then((sqlite) => avecPatience(() => sqlite.installOpfsSAHPoolVfs({ name: "fiessou" })));
reserve.catch(() => undefined);
const depots = new Map<string, Promise<Depot>>();

function depotDe(activite: string): Promise<Depot> {
  const ouvert = depots.get(activite);
  if (ouvert) return ouvert;
  const ouverture = reserve.then(async (r) => {
    // Un fichier et son journal temporaire par activité.
    await r.reserveMinimumCapacity(2 * depots.size + 4);
    const db = new r.OpfsSAHPoolDb(`/${activite}.db`);
    const base: Base = {
      lire: async <T>(sql: string, params: Valeur[] = []) => db.selectObjects(sql, params) as T[],
      ecrire: async (sql, params = []) => void db.exec({ sql, bind: params.length > 0 ? params : undefined }),
    };
    return Depot.ouvrir(base);
  });
  depots.set(activite, ouverture);
  ouverture.catch(() => depots.delete(activite));
  return ouverture;
}

/** Après un rechargement, l'ancienne page peut garder le fichier un instant. */
async function avecPatience<T>(faire: () => Promise<T>): Promise<T> {
  for (let essai = 1; ; essai++) {
    try {
      return await faire();
    } catch (erreur) {
      if (essai === 10) throw erreur;
      await new Promise((r) => setTimeout(r, 150 * essai));
    }
  }
}

export interface Demande {
  numero: number;
  /** Null : vérifie seulement que le stockage de l'appareil est utilisable. */
  activite: string | null;
  methode: string;
  args: unknown[];
}

self.onmessage = async ({ data }: MessageEvent<Demande>) => {
  try {
    if (data.activite === null) {
      await reserve;
      return self.postMessage({ numero: data.numero });
    }
    const cible = (await depotDe(data.activite)) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    self.postMessage({ numero: data.numero, resultat: await cible[data.methode]!(...data.args) });
  } catch (e) {
    const erreur = e instanceof Error ? e : new Error(String(e));
    self.postMessage({ numero: data.numero, erreur: { nom: erreur.name, message: erreur.message } });
  }
};
