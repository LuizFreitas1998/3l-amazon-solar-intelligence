import "server-only";
/**
 * Rotina de atualização dos catálogos de fornecedores (Aldo Solar, Belenus e Fotus).
 * Roda todo dia pela tarefa agendada (scripts/atualizar-catalogos.ts) e também sob demanda.
 * Cada tentativa vira um registro em catalogo_consultas, com sucesso ou o motivo da falha.
 * Itens que não vierem numa consulta mantêm a data antiga: nunca aparecem como atuais.
 */
import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { consultarFornecedor, estadoFornecedor, ErroFornecedor, FORNECEDORES_SERVIDOR, type IdFornecedor } from "./fornecedores-servidor";
import { normalizar } from "./importacao";

export const chaveItem = (i: { sku?: string; descricao: string }) => (i.sku?.trim() ? `sku:${i.sku.trim().toUpperCase()}` : `desc:${normalizar(i.descricao)}`);

export interface ResultadoRotina {
  fornecedor: string;
  status: "sucesso" | "falha" | "depende_de_api" | "nao_configurado";
  itens: number;
  mensagem: string;
  ultimaAtualizacaoComSucesso?: string;
}

export async function atualizarFornecedor(id: IdFornecedor, origem: "rotina_diaria" | "manual", usuarioId: number | null = null): Promise<ResultadoRotina> {
  const nome = FORNECEDORES_SERVIDOR[id].nome;
  const est = estadoFornecedor(id);
  const [c] = await db.insert(schema.catalogoConsultas).values({ fornecedor: nome, origem, status: "em_andamento", usuarioId }).returning({ id: schema.catalogoConsultas.id });
  const fechar = async (r: Omit<ResultadoRotina, "fornecedor" | "ultimaAtualizacaoComSucesso">, codigo?: string) => {
    await db
      .update(schema.catalogoConsultas)
      .set({ status: r.status, itens: r.itens, mensagem: r.mensagem, codigo, concluidoEm: new Date() })
      .where(eq(schema.catalogoConsultas.id, c.id));
    const [ok] = await db
      .select({ em: schema.catalogoConsultas.concluidoEm })
      .from(schema.catalogoConsultas)
      .where(sql`${schema.catalogoConsultas.fornecedor} = ${nome} and ${schema.catalogoConsultas.status} = 'sucesso'`)
      .orderBy(desc(schema.catalogoConsultas.concluidoEm))
      .limit(1);
    return { fornecedor: nome, ...r, ultimaAtualizacaoComSucesso: ok?.em?.toISOString() };
  };
  if (est.estado !== "pronto") return fechar({ status: est.estado, itens: 0, mensagem: est.mensagem });
  try {
    const r = await consultarFornecedor(id, () => randomUUID());
    const quando = new Date(r.consultadoEm);
    // Tudo ou nada: uma falha no meio não deixa o catálogo com parte dos itens novos e parte antigos.
    await db.transaction(async (tx) => {
      for (const item of r.itens) {
        const chave = chaveItem(item);
        await tx
          .insert(schema.catalogoItens)
          .values({ fornecedor: nome, chave, dados: item as never, preco: item.preco, consultadoEm: quando, consultaId: c.id })
          .onConflictDoUpdate({ target: [schema.catalogoItens.fornecedor, schema.catalogoItens.chave], set: { dados: item as never, preco: item.preco, consultadoEm: quando, consultaId: c.id } });
      }
    });
    return fechar({ status: "sucesso", itens: r.itens.length, mensagem: `${r.itens.length} ${r.itens.length === 1 ? "item atualizado" : "itens atualizados"}${r.ignoradas ? `, ${r.ignoradas} ignorados` : ""}.` });
  } catch (e) {
    const err = e instanceof ErroFornecedor ? e : new ErroFornecedor(nome, "indisponivel", "Falha inesperada ao gravar a consulta; o catálogo anterior foi mantido.");
    return fechar({ status: "falha", itens: 0, mensagem: err.message }, err.codigo);
  }
}

/** Atualiza todos os fornecedores, um de cada vez; a falha de um não impede o outro. */
export async function atualizarTodos(origem: "rotina_diaria" | "manual", usuarioId: number | null = null): Promise<ResultadoRotina[]> {
  const out: ResultadoRotina[] = [];
  for (const id of Object.keys(FORNECEDORES_SERVIDOR) as IdFornecedor[]) out.push(await atualizarFornecedor(id, origem, usuarioId));
  return out;
}
