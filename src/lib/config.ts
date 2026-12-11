import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { CONFIG_COMERCIAL_PADRAO, PREMISSAS_PADRAO, type ConfigComercial, type PremissasFinanceiras } from "./domain";

async function ler<T>(chave: string, padrao: T): Promise<T> {
  const [r] = await db.select().from(schema.configuracoes).where(eq(schema.configuracoes.chave, chave));
  return r ? { ...padrao, ...(r.valor as object) } : padrao;
}
export const lerConfigComercial = () => ler<ConfigComercial>("comercial", CONFIG_COMERCIAL_PADRAO);
export const lerPremissas = () => ler<PremissasFinanceiras>("premissas", PREMISSAS_PADRAO);
export async function salvarConfig(chave: string, valor: unknown) {
  await db
    .insert(schema.configuracoes)
    .values({ chave, valor: valor as never })
    .onConflictDoUpdate({ target: schema.configuracoes.chave, set: { valor: valor as never, atualizadoEm: new Date() } });
}
