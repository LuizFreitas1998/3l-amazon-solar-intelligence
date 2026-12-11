import Link from "next/link";
import { eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { Cabecalho, Kpi, Aviso, Vazio } from "@/components/ui";
import { GraficoBarrasSimples } from "@/components/Graficos";
import { STATUS_COMERCIAL, STATUS_TECNICO, SEGMENTO_NOME } from "@/lib/domain";
import { moeda, num, pct, anos } from "@/lib/format";

/** Data de corte do filtro de período (executa no servidor a cada requisição). */
function inicioPeriodo(dias: number) {
  return new Date(Date.now() - dias * 86400000);
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ periodo?: string; negado?: string }> }) {
  const s = await exigirSessao("dashboard");
  const { periodo = "365", negado } = await searchParams;
  const desde = inicioPeriodo(Number(periodo));
  const verCustos = pode(s.perfil, "custos");
  const linhas = await db
    .select({ p: schema.propostas, segmento: schema.clientes.segmento, uf: schema.clientes.uf, vendedor: schema.usuarios.nome, ficticio: schema.clientes.ficticio })
    .from(schema.propostas)
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.propostas.clienteId))
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.propostas.vendedorId))
    .where(gte(schema.propostas.criadoEm, desde));
  const comissoes = verCustos ? await db.select().from(schema.comissoes) : [];
  const preco = (p: typeof linhas[number]["p"]) => (p.precificacao as { precoFinal?: number } | null)?.precoFinal ?? 0;
  const kwp = (p: typeof linhas[number]["p"]) => (p.dimensionamento as { resultado?: { kwp?: number } } | null)?.resultado?.kwp ?? 0;
  const vendidas = linhas.filter((l) => l.p.statusComercial === "aprovada");
  const decididas = linhas.filter((l) => ["aprovada", "perdida"].includes(l.p.statusComercial));
  const emitido = linhas.reduce((a, l) => a + preco(l.p), 0);
  const vendido = vendidas.reduce((a, l) => a + preco(l.p), 0);
  const lucro = vendidas.reduce((a, l) => a + ((l.p.precificacao as { dre?: { lucroLiquido: number } })?.dre?.lucroLiquido ?? 0), 0);
  const mc = vendidas.reduce((a, l) => a + ((l.p.precificacao as { dre?: { margemContribuicao: number } })?.dre?.margemContribuicao ?? 0), 0);
  const paybacks = vendidas.map((l) => (l.p.viabilidade as { paybackSimples?: number | null } | null)?.paybackSimples).filter((x): x is number => x != null);
  const pipeline = Object.entries(STATUS_COMERCIAL).map(([k, st]) => ({ nome: st.nome, valor: linhas.filter((l) => l.p.statusComercial === k).reduce((a, l) => a + preco(l.p), 0) }));
  const eng = Object.entries(STATUS_TECNICO).map(([k, st]) => ({ nome: st.nome, valor: linhas.filter((l) => l.p.statusTecnico === k).length }));
  const agrupar = (chave: (l: typeof linhas[number]) => string) => {
    const m = new Map<string, number>();
    for (const l of vendidas) m.set(chave(l), (m.get(chave(l)) ?? 0) + preco(l.p));
    return [...m.entries()].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  };
  const ranking = agrupar((l) => l.vendedor ?? "Sem vendedor");
  const temFicticio = linhas.some((l) => l.ficticio || l.p.ficticio);

  return (
    <>
      <Cabecalho
        titulo="Dashboard executivo"
        subtitulo={`Olá, ${s.nome.split(" ")[0]}. Indicadores das propostas criadas no período.`}
        acoes={
          <form className="flex gap-2">
            <select name="periodo" defaultValue={periodo} className="input">
              <option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="365">Últimos 12 meses</option><option value="3650">Tudo</option>
            </select>
            <button className="btn-secundario">Aplicar</button>
          </form>
        }
      />
      {negado && <div className="mb-4"><Aviso tipo="erro">Seu perfil não tem acesso ao módulo solicitado.</Aviso></div>}
      {temFicticio && <div className="mb-4"><Aviso tipo="alerta">O painel inclui dados fictícios de demonstração.</Aviso></div>}
      {linhas.length === 0 ? (
        <Vazio>Nenhuma proposta no período. <Link href="/propostas/nova" className="text-laranja-500 underline">Criar a primeira</Link></Vazio>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi rotulo="Propostas emitidas" valor={moeda(emitido)} detalhe={`${linhas.length} propostas`} />
            <Kpi rotulo="Vendas realizadas" valor={moeda(vendido)} detalhe={`${vendidas.length} ${vendidas.length === 1 ? "venda" : "vendas"}`} destaque />
            <Kpi rotulo="Taxa de conversão" valor={decididas.length ? pct(vendidas.length / decididas.length) : "—"} detalhe="vendas ÷ (vendas + perdidas)" />
            <Kpi rotulo="Ticket médio" valor={vendidas.length ? moeda(vendido / vendidas.length) : "—"} />
            <Kpi rotulo="Potência vendida" valor={`${num(vendidas.reduce((a, l) => a + kwp(l.p), 0), 1)} kWp`} detalhe={`dimensionada: ${num(linhas.reduce((a, l) => a + kwp(l.p), 0), 1)} kWp`} />
            <Kpi rotulo="Payback médio vendido" valor={paybacks.length ? anos(paybacks.reduce((a, b) => a + b, 0) / paybacks.length) : "—"} />
            {verCustos && <Kpi rotulo="Margem líquida média" valor={vendido ? pct(lucro / vendido) : "—"} detalhe={`lucro estimado ${moeda(lucro)} · MC ${moeda(mc)}`} />}
            {verCustos && <Kpi rotulo="Comissões" valor={moeda(comissoes.filter((c) => c.status !== "cancelada").reduce((a, c) => a + c.valor - c.valorPago, 0))} detalhe={`a pagar · pagas ${moeda(comissoes.reduce((a, c) => a + c.valorPago, 0))}`} />}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card"><div className="mb-2 text-sm font-semibold">Pipeline comercial por status (R$)</div><GraficoBarrasSimples dados={pipeline} /></div>
            <div className="card"><div className="mb-2 text-sm font-semibold">Engenharia: propostas por status técnico</div><GraficoBarrasSimples dados={eng} formato="num" /></div>
            <div className="card"><div className="mb-2 text-sm font-semibold">Ranking de vendedores (vendas, R$)</div>{ranking.length ? <GraficoBarrasSimples dados={ranking} /> : <p className="text-sm text-suave">Sem vendas no período.</p>}</div>
            <div className="card"><div className="mb-2 text-sm font-semibold">Vendas por segmento e por tecnologia (R$)</div>
              {vendidas.length ? <GraficoBarrasSimples dados={[...agrupar((l) => SEGMENTO_NOME[l.segmento] ?? l.segmento), ...agrupar((l) => (l.p.tipoSistema === "on_grid" ? "On Grid" : "Off Grid"))]} /> : <p className="text-sm text-suave">Sem vendas no período.</p>}
            </div>
          </div>
          <p className="text-xs text-suave">Fase 3: mapa de vendas por região, cascata de resultado, custos previstos × realizados, ranking de fornecedores e filtros por vendedor, estado e fornecedor.</p>
        </div>
      )}
    </>
  );
}
