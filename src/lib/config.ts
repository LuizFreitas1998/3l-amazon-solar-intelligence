import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { parametrosCustosVazios, custosInstalacaoDefinidos, type ParametrosCustos } from "./engine/bom";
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

export interface CustosInstalacaoConfig {
  valores: ParametrosCustos;
  /** usuario: definidos pela empresa; demonstracao: fictícios do ambiente de demonstração. */
  origem: "usuario" | "demonstracao" | null;
  atualizadoEm: Date | null;
}
/** Custos de instalação: premissas da empresa, sem valor fixo no código. */
export async function lerCustosInstalacao(): Promise<CustosInstalacaoConfig> {
  const [r] = await db.select().from(schema.configuracoes).where(eq(schema.configuracoes.chave, "custos_instalacao"));
  const v = r?.valor as { valores?: Partial<ParametrosCustos>; origem?: "usuario" | "demonstracao" } | undefined;
  const valores = { ...parametrosCustosVazios(), ...(v?.valores ?? {}) };
  return { valores, origem: custosInstalacaoDefinidos(valores) ? (v?.origem ?? "usuario") : null, atualizadoEm: r?.atualizadoEm ?? null };
}
