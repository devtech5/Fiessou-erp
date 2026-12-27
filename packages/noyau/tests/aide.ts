import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

import type { Base, Valeur } from "../src/index.ts";

const sqlite = await sqlite3InitModule();

export function baseMemoire(): Base {
  const db = new sqlite.oo1.DB(":memory:");
  return {
    lire: async <T>(sql: string, params: Valeur[] = []) => db.selectObjects(sql, params) as T[],
    ecrire: async (sql, params = []) => void db.exec({ sql, bind: params.length ? params : undefined }),
  };
}
