import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

export interface Textos {
  institucional: string;
  garantiaInstalacaoAnos: number;
}
export const TEXTOS_PADRAO: Textos = {
  institucional:
    "A 3L Amazon oferece soluções completas em energia solar fotovoltaica: análise da conta de energia, engenharia, fornecimento de equipamentos, instalação, homologação e acompanhamento do desempenho. Esta proposta foi elaborada a partir dos dados de consumo informados e de premissas técnicas e econômicas explicitadas ao longo do documento.",
  garantiaInstalacaoAnos: 1,
};
export async function lerTextos(): Promise<Textos> {
  const [r] = await db.select().from(schema.configuracoes).where(eq(schema.configuracoes.chave, "textos"));
  return r ? { ...TEXTOS_PADRAO, ...(r.valor as object) } : TEXTOS_PADRAO;
}
