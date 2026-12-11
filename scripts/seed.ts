/**
 * Dados demonstrativos — TODOS FICTÍCIOS.
 * Uso: npm run db:seed   (use -- --forcar para apagar e recriar)
 */
import { semear } from "./seed-dados";

semear(process.argv[2] === "--forcar")
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
