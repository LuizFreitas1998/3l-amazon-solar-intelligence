import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres>; db?: Db };

/** Conecta só no primeiro uso: o build (ex.: Docker no Render) não precisa de DATABASE_URL. */
function obterDb(): Db {
  if (globalForDb.db) return globalForDb.db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada (veja .env.example).");
  const client = globalForDb.pg ?? postgres(url, { max: 10, prepare: false });
  globalForDb.pg = client;
  globalForDb.db = drizzle(client, { schema });
  return globalForDb.db;
}

export const db = new Proxy({} as Db, {
  get(_, prop) {
    const real = obterDb();
    const v = Reflect.get(real, prop, real);
    return typeof v === "function" ? v.bind(real) : v;
  },
});
export { schema };
