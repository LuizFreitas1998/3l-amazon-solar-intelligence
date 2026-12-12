import { randomUUID } from "node:crypto";
import { lerSessao, auditar } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { estadoFornecedor, consultarFornecedor, ehFornecedor, ErroFornecedor, FORNECEDORES_SERVIDOR } from "@/lib/catalogo/fornecedores-servidor";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ fornecedor: string }> };
const autorizado = async () => {
  const s = await lerSessao();
  return s && pode(s.perfil, "equipamentos") && pode(s.perfil, "custos") ? s : null;
};

/** Estado do conector (sem expor credenciais). GET /api/catalogo/aldo ou /api/catalogo/belenus. */
export async function GET(_: Request, ctx: Ctx) {
  if (!(await autorizado())) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  const id = (await ctx.params).fornecedor;
  if (!ehFornecedor(id)) return Response.json({ erro: "Fornecedor desconhecido" }, { status: 404 });
  return Response.json({ fornecedor: FORNECEDORES_SERVIDOR[id].nome, ...estadoFornecedor(id) }, { headers: { "Cache-Control": "no-store" } });
}

/** Nova consulta autenticada ao catálogo e aos preços do fornecedor. */
export async function POST(_: Request, ctx: Ctx) {
  const s = await autorizado();
  if (!s) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  const id = (await ctx.params).fornecedor;
  if (!ehFornecedor(id)) return Response.json({ erro: "Fornecedor desconhecido" }, { status: 404 });
  try {
    const r = await consultarFornecedor(id, () => randomUUID());
    await auditar(s.uid, "consulta_fornecedor", "catalogo", null, { fornecedor: r.fornecedor, itens: r.itens.length, ignoradas: r.ignoradas, consultadoEm: r.consultadoEm });
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const codigo = e instanceof ErroFornecedor ? e.codigo : "indisponivel";
    const mensagem = e instanceof ErroFornecedor ? e.message : `Falha inesperada na consulta à ${FORNECEDORES_SERVIDOR[id].nome}.`;
    await auditar(s.uid, "consulta_fornecedor_falhou", "catalogo", null, { fornecedor: FORNECEDORES_SERVIDOR[id].nome, codigo });
    const status = codigo === "limite" ? 429 : codigo === "acao_humana" ? 428 : codigo === "credencial_invalida" ? 424 : 502;
    return Response.json({ fornecedor: FORNECEDORES_SERVIDOR[id].nome, codigo, mensagem }, { status });
  }
}
