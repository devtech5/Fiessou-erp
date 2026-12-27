import { fileURLToPath } from "node:url";

import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "./schema.ts";

export type Base = PgDatabase<PgQueryResultHKT, typeof schema>;

const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

/** PostgreSQL si DATABASE_URL est donnée ; sinon PGlite, un PostgreSQL embarqué, pour le développement et les tests. */
export async function ouvrirBase(url: string | undefined, dossierLocal?: string): Promise<Base> {
  if (url) {
    const [{ default: postgres }, { drizzle }, { migrate }] = await Promise.all([
      import("postgres"),
      import("drizzle-orm/postgres-js"),
      import("drizzle-orm/postgres-js/migrator"),
    ]);
    const base = drizzle(postgres(url), { schema });
    await migrate(base, { migrationsFolder });
    return base as unknown as Base;
  }
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const base = drizzle(await PGlite.create(dossierLocal), { schema });
  await migrate(base, { migrationsFolder });
  return base as unknown as Base;
}
