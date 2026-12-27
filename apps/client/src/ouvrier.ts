/// <reference lib="webworker" />
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

import { Depot, type Base, type Valeur } from "@fiessou/noyau";

/**
 * SQLite tourne ici, à l'écart de l'écran. Le fichier vit dans le stockage
 * privé du navigateur (OPFS) : il reste après la fermeture et sans réseau.
 */
async function ouvrir(): Promise<Depot> {
  const sqlite = await sqlite3InitModule();
  const reserve = await avecPatience(() => sqlite.installOpfsSAHPoolVfs({ name: "fiessou" }));
  const db = new reserve.OpfsSAHPoolDb("/fiessou.db");
  const base: Base = {
    lire: async <T>(sql: string, params: Valeur[] = []) => db.selectObjects(sql, params) as T[],
    ecrire: async (sql, params = []) => void db.exec({ sql, bind: params.length > 0 ? params : undefined }),
  };
  return Depot.ouvrir(base);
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

const depot = ouvrir();
depot.catch(() => undefined);

self.onmessage = async ({ data }: MessageEvent<{ numero: number; methode: string; args: unknown[] }>) => {
  try {
    const cible = (await depot) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    self.postMessage({ numero: data.numero, resultat: await cible[data.methode]!(...data.args) });
  } catch (e) {
    const erreur = e instanceof Error ? e : new Error(String(e));
    self.postMessage({ numero: data.numero, erreur: { nom: erreur.name, message: erreur.message } });
  }
};
