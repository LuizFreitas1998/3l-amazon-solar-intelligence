/**
 * Versão offline: aplica as migrações no banco embutido (PGlite) e, se estiver vazio,
 * carrega os dados de demonstração fictícios. Roda antes de iniciar o servidor.
 */
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";

const url = process.env.DATABASE_URL ?? "";
if (!url.startsWith("pglite:")) throw new Error("Use DATABASE_URL=pglite:<pasta>.");
const raiz = process.env.APP_ROOT ?? process.cwd();

const cliente = new PGlite(url.slice("pglite:".length));
await migrate(drizzle(cliente), { migrationsFolder: path.join(raiz, "drizzle") });
const { rows } = await cliente.query<{ n: number }>("select count(*)::int as n from usuarios");
await cliente.close();
if (rows[0].n === 0) {
  console.log("Primeira execução: carregando dados de demonstração (fictícios)…");
  const { semear } = await import("../scripts/seed-dados");
  await semear(true);
} else {
  console.log("Banco local pronto.");
}
