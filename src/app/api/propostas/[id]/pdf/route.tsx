import { renderToBuffer } from "@react-pdf/renderer";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { lerSessao, auditar } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { PropostaPDF } from "@/lib/pdf/PropostaPDF";
import type { EstadoProposta, ResultadoProposta } from "@/lib/proposta";
import { STATUS_COMISSAO } from "@/lib/engine/commissions";
import { lerTextos } from "@/lib/textos";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await lerSessao();
  if (!s || !pode(s.perfil, "propostas")) return new Response("Não autorizado", { status: 401 });
  const versao = new URL(req.url).searchParams.get("versao") === "gerencial" ? "gerencial" : "comercial";
  if (versao === "gerencial" && !pode(s.perfil, "custos")) return new Response("A versão gerencial é restrita à diretoria, financeiro e administração.", { status: 403 });
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return new Response("Não encontrado", { status: 404 });
  const [l] = await db
    .select({ p: schema.propostas, c: schema.clientes, uc: schema.unidadesConsumidoras, vendedor: schema.usuarios.nome })
    .from(schema.propostas)
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.propostas.clienteId))
    .leftJoin(schema.unidadesConsumidoras, eq(schema.unidadesConsumidoras.id, schema.propostas.ucId))
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.propostas.vendedorId))
    .where(eq(schema.propostas.id, id));
  if (!l) return new Response("Não encontrada", { status: 404 });
  const dim = l.p.dimensionamento as { estado: EstadoProposta; resultado?: ResultadoProposta };
  if (!dim.resultado || !l.p.precificacao) return new Response("Salve a proposta com o dimensionamento e a precificação completos antes de gerar o PDF.", { status: 409 });
  const comissoes = versao === "gerencial" ? await db.select().from(schema.comissoes).where(eq(schema.comissoes.propostaId, id)) : [];
  const textos = await lerTextos();
  const buf = await renderToBuffer(
    <PropostaPDF
      versao={versao}
      codigo={l.p.codigo}
      revisao={l.p.versao}
      emitidaEm={l.p.atualizadoEm}
      validadeDias={l.p.validadeDias}
      condicoesPagamento={l.p.condicoesPagamento ?? ""}
      ficticio={l.p.ficticio}
      cliente={l.c}
      uc={l.uc}
      vendedor={l.vendedor}
      estado={dim.estado}
      onGrid={dim.resultado.onGrid}
      offGrid={dim.resultado.offGrid}
      kwp={dim.resultado.kwp}
      geracaoMensal={dim.resultado.geracaoMensal}
      geracaoAnual={dim.resultado.geracaoAnual}
      itens={(l.p.custos as { itens: never[] } | null)?.itens ?? []}
      precificacao={l.p.precificacao as never}
      viabilidade={l.p.viabilidade as never}
      comissoes={comissoes.map((c) => ({ nome: c.beneficiarioNome, regra: c.regraNome, valor: c.valor, status: STATUS_COMISSAO[c.status as keyof typeof STATUS_COMISSAO] ?? c.status }))}
      textoInstitucional={textos.institucional}
      garantiaInstalacaoAnos={textos.garantiaInstalacaoAnos}
    />,
  );
  await auditar(s.uid, `pdf_${versao}`, "proposta", id);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${l.p.codigo}-rev${l.p.versao}-${versao}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
