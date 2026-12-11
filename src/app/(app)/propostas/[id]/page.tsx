import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { Cabecalho, Selo, SeloFicticio, Aviso } from "@/components/ui";
import { EditorProposta, type ItemCatalogo } from "@/components/EditorProposta";
import { STATUS_COMERCIAL, STATUS_TECNICO } from "@/lib/domain";
import { STATUS_COMISSAO } from "@/lib/engine/commissions";
import type { EstadoProposta, ResultadoProposta } from "@/lib/proposta";
import { redigirEstado, resumoPreco } from "@/lib/redacao";
import { alterarStatusComercial, alterarStatusTecnico, novaVersaoAPartirDeAprovada } from "../actions";
import { moeda, dataHora } from "@/lib/format";
import { FileDown } from "lucide-react";

export default async function Proposta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; erro?: string }> }) {
  const s = await exigirSessao("propostas");
  const id = Number((await params).id);
  const { aba, erro } = await searchParams;
  const [linha] = await db
    .select({ p: schema.propostas, cliente: schema.clientes })
    .from(schema.propostas)
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.propostas.clienteId))
    .where(eq(schema.propostas.id, id));
  if (!linha) notFound();
  const { p, cliente } = linha;
  const verCustos = pode(s.perfil, "custos");
  const [equip, versoes, comissoes] = await Promise.all([
    db.select().from(schema.equipamentos).where(eq(schema.equipamentos.disponivel, true)),
    db.select({ v: schema.versoesProposta.versao, em: schema.versoesProposta.criadoEm, por: schema.usuarios.nome }).from(schema.versoesProposta).leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.versoesProposta.usuarioId)).where(eq(schema.versoesProposta.propostaId, id)).orderBy(desc(schema.versoesProposta.versao)).limit(10),
    pode(s.perfil, "comissoes_todas") ? db.select().from(schema.comissoes).where(eq(schema.comissoes.propostaId, id)) : Promise.resolve([]),
  ]);
  const catalogo: ItemCatalogo[] = equip.map((e) => {
    const sp = e.especificacoes as Record<string, number>;
    return {
      id: e.id,
      tipo: e.tipo,
      ficticio: e.ficticio,
      descricao: `${e.fabricante} ${e.modelo}`,
      custo: verCustos ? e.precoCusto * (1 + e.impostosPct) * (1 + e.fretePct) : 0,
      potenciaWp: sp.potenciaWp,
      areaM2: sp.areaM2,
      potenciaKw: sp.potenciaKw,
      capacidadeKwh: sp.capacidadeKwh,
      tensaoV: sp.tensaoV,
      garantiaAnos: e.garantiaAnos ?? undefined,
    };
  });
  const dim = p.dimensionamento as { estado: EstadoProposta; resultado?: Omit<ResultadoProposta, "itens" | "precificacao" | "viabilidade"> };
  const resultadoServidor: ResultadoProposta | null = dim.resultado
    ? { ...dim.resultado, itens: [], precificacao: (p.precificacao ?? undefined) as never, viabilidade: (p.viabilidade ?? undefined) as never }
    : null;
  const estado = verCustos ? dim.estado : redigirEstado(dim.estado);
  const st = STATUS_TECNICO[p.statusTecnico];
  const sc = STATUS_COMERCIAL[p.statusComercial];
  const bloqueada = p.statusComercial === "aprovada";

  return (
    <>
      <Cabecalho
        titulo={`${p.codigo} · v${p.versao}`}
        subtitulo={<><Link href={`/clientes/${cliente.id}`} className="hover:text-laranja-500">{cliente.nome}</Link> · {p.tipoSistema === "on_grid" ? "On Grid" : "Off Grid"} {p.ficticio && <SeloFicticio />}</>}
        acoes={
          <>
            <a href={`/api/propostas/${p.id}/pdf?versao=comercial`} target="_blank" className="btn-secundario"><FileDown className="h-4 w-4" />PDF comercial</a>
            {verCustos && <a href={`/api/propostas/${p.id}/pdf?versao=gerencial`} target="_blank" className="btn-secundario"><FileDown className="h-4 w-4" />PDF gerencial</a>}
          </>
        }
      />
      {erro && <div className="mb-4"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="card">
          <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">Status técnico</span><Selo cor={st?.cor}>{st?.nome}</Selo></div>
          <form action={alterarStatusTecnico} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={p.id} />
            {p.statusTecnico === "preliminar" && <button name="status" value="em_analise" className="btn-secundario !py-1 text-xs">Enviar para análise</button>}
            {pode(s.perfil, "aprovacao_tecnica") && p.statusTecnico !== "aprovado" && <button name="status" value="aprovado" className="btn-secundario !py-1 text-xs">Aprovar (resp. técnico)</button>}
            {pode(s.perfil, "aprovacao_tecnica") && p.statusTecnico !== "reprovado" && <button name="status" value="reprovado" className="btn-secundario !py-1 text-xs">Reprovar</button>}
          </form>
        </div>
        <div className="card">
          <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">Status comercial</span><Selo cor={sc?.cor}>{sc?.nome}</Selo></div>
          <form action={alterarStatusComercial} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={p.id} />
            {!bloqueada && p.statusComercial !== "enviada" && p.statusComercial !== "aguardando_aprovacao" && <button name="status" value="enviada" className="btn-secundario !py-1 text-xs">Marcar como enviada</button>}
            {!bloqueada && p.statusComercial !== "aguardando_aprovacao" && <button name="status" value="negociacao" className="btn-secundario !py-1 text-xs">Em negociação</button>}
            {p.statusComercial === "aguardando_aprovacao" && pode(s.perfil, "aprovacao_margem") && <button name="status" value="liberar_margem" className="btn-secundario !py-1 text-xs">Aprovar margem (diretoria)</button>}
            {!bloqueada && <button name="status" value="aprovada" className="btn-primario !py-1 text-xs">Aprovar venda</button>}
            {!bloqueada && <button name="status" value="perdida" className="btn-secundario !py-1 text-xs">Perdida</button>}
          </form>
          {bloqueada && (
            <form action={novaVersaoAPartirDeAprovada} className="mt-2"><input type="hidden" name="id" value={p.id} /><button className="btn-secundario !py-1 text-xs">Gerar revisão</button></form>
          )}
          <p className="mt-2 text-xs text-suave">A venda só é aprovada com o dimensionamento aprovado pela Engenharia. Preço abaixo da margem mínima exige a diretoria.</p>
        </div>
        <div className="card text-sm">
          <div className="mb-2 font-semibold">Histórico de versões</div>
          {versoes.length === 0 ? <p className="text-suave">Ainda não salva.</p> : (
            <ul className="space-y-1">{versoes.map((v) => <li key={v.v} className="flex justify-between"><span>v{v.v} · {v.por ?? "—"}</span><span className="text-suave">{dataHora(v.em)}</span></li>)}</ul>
          )}
        </div>
      </div>
      {comissoes.length > 0 && (
        <div className="mb-6">
          <Aviso tipo="info">Comissões: {comissoes.map((c) => `${c.beneficiarioNome} (${c.regraNome}) ${moeda(c.valor)} – ${STATUS_COMISSAO[c.status as keyof typeof STATUS_COMISSAO]}`).join("; ")}. <Link href="/comissoes" className="underline">Gerenciar</Link></Aviso>
        </div>
      )}
      <EditorProposta
        id={p.id}
        estado={estado}
        resultadoServidor={resultadoServidor && !verCustos ? { ...resultadoServidor, precificacao: undefined } : resultadoServidor}
        precoServidor={resumoPreco(resultadoServidor)}
        catalogo={catalogo}
        verCustos={verCustos}
        editarTecnico={pode(s.perfil, "dimensionamento")}
        bloqueada={bloqueada}
        coordenadas={{ lat: cliente.latitude, lng: cliente.longitude }}
        condicoesPagamento={p.condicoesPagamento ?? ""}
        validadeDias={p.validadeDias}
        abaInicial={aba}
      />
    </>
  );
}
