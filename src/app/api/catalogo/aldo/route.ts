import { randomUUID } from "node:crypto";
import { lerSessao, auditar } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { estadoAldo, consultarAldo, ErroAldo } from "@/lib/catalogo/aldo-servidor";

export const dynamic = "force-dynamic";

const autorizado = async () => {
  const s = await lerSessao();
  return s && pode(s.perfil, "equipamentos") && pode(s.perfil, "custos") ? s : null;
};

/** Estado do conector (sem expor credenciais). */
export async function GET() {
  if (!(await autorizado())) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  return Response.json(estadoAldo(), { headers: { "Cache-Control": "no-store" } });
}

/** Nova consulta autenticada ao catálogo e aos preços. */
export async function POST() {
  const s = await autorizado();
  if (!s) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  try {
    const r = await consultarAldo(() => randomUUID());
    await auditar(s.uid, "consulta_aldo", "catalogo", null, { itens: r.itens.length, ignoradas: r.ignoradas, consultadoEm: r.consultadoEm });
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const codigo = e instanceof ErroAldo ? e.codigo : "indisponivel";
    const mensagem = e instanceof ErroAldo ? e.message : "Falha inesperada na consulta à Aldo Solar.";
    await auditar(s.uid, "consulta_aldo_falhou", "catalogo", null, { codigo });
    const status = codigo === "limite" ? 429 : codigo === "acao_humana" ? 428 : codigo === "credencial_invalida" ? 424 : 502;
    return Response.json({ codigo, mensagem }, { status });
  }
}
