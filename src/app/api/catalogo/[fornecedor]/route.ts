import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { lerSessao, auditar } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { estadoFornecedor, ehFornecedor, FORNECEDORES_SERVIDOR } from "@/lib/catalogo/fornecedores-servidor";
import { atualizarFornecedor } from "@/lib/catalogo/rotina";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ fornecedor: string }> };
const autorizado = async () => {
  const s = await lerSessao();
  return s && pode(s.perfil, "equipamentos") && pode(s.perfil, "custos") ? s : null;
};

/** Estado do conector e últimas consultas (sem expor credenciais). GET /api/catalogo/aldo ou /api/catalogo/belenus. */
export async function GET(_: Request, ctx: Ctx) {
  if (!(await autorizado())) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  const id = (await ctx.params).fornecedor;
  if (!ehFornecedor(id)) return Response.json({ erro: "Fornecedor desconhecido" }, { status: 404 });
  const nome = FORNECEDORES_SERVIDOR[id].nome;
  const consultas = await db
    .select({ status: schema.catalogoConsultas.status, origem: schema.catalogoConsultas.origem, mensagem: schema.catalogoConsultas.mensagem, itens: schema.catalogoConsultas.itens, em: schema.catalogoConsultas.concluidoEm })
    .from(schema.catalogoConsultas)
    .where(eq(schema.catalogoConsultas.fornecedor, nome))
    .orderBy(desc(schema.catalogoConsultas.iniciadoEm))
    .limit(10);
  return Response.json({ fornecedor: nome, ...estadoFornecedor(id), consultas }, { headers: { "Cache-Control": "no-store" } });
}

/** Nova consulta autenticada, gravada no catálogo vigente e no histórico de consultas. */
export async function POST(_: Request, ctx: Ctx) {
  const s = await autorizado();
  if (!s) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  const id = (await ctx.params).fornecedor;
  if (!ehFornecedor(id)) return Response.json({ erro: "Fornecedor desconhecido" }, { status: 404 });
  const r = await atualizarFornecedor(id, "manual", s.uid);
  await auditar(s.uid, "consulta_fornecedor", "catalogo", null, { fornecedor: r.fornecedor, status: r.status, itens: r.itens });
  return Response.json(r, { status: r.status === "sucesso" ? 200 : r.status === "falha" ? 502 : 424, headers: { "Cache-Control": "no-store" } });
}
