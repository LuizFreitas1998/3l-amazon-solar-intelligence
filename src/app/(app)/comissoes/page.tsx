import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { Cabecalho, Kpi, Selo, Vazio } from "@/components/ui";
import { STATUS_COMISSAO, BASES_COMISSAO, comissaoLiberada } from "@/lib/engine/commissions";
import { moeda, pct, data } from "@/lib/format";
import { atualizarComissao } from "./actions";

const COR: Record<string, string> = { prevista: "cinza", venda_aprovada: "azul", contrato_assinado: "azul", provisionada: "amarelo", liberada: "laranja", parcialmente_paga: "laranja", paga: "verde", cancelada: "vermelho" };

export default async function Comissoes({ searchParams }: { searchParams: Promise<{ vendedor?: string }> }) {
  const s = await exigirSessao("comissoes");
  const todas = pode(s.perfil, "comissoes_todas");
  const { vendedor } = await searchParams;
  const filtroId = todas ? (vendedor ? Number(vendedor) : null) : s.uid;
  const linhas = await db
    .select({ c: schema.comissoes, codigo: schema.propostas.codigo, propostaId: schema.propostas.id, preco: schema.propostas.precificacao, cliente: schema.clientes.nome })
    .from(schema.comissoes)
    .innerJoin(schema.propostas, eq(schema.propostas.id, schema.comissoes.propostaId))
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.propostas.clienteId))
    .where(filtroId ? eq(schema.comissoes.beneficiarioId, filtroId) : undefined)
    .orderBy(desc(schema.comissoes.criadoEm));
  const vendedores = todas ? await db.select({ id: schema.usuarios.id, nome: schema.usuarios.nome }).from(schema.usuarios).where(eq(schema.usuarios.perfil, "comercial")) : [];
  const ativas = linhas.filter((l) => l.c.status !== "cancelada");
  const total = ativas.reduce((a, l) => a + l.c.valor, 0);
  const pago = ativas.reduce((a, l) => a + l.c.valorPago, 0);
  const provisionado = ativas.filter((l) => ["provisionada", "liberada", "parcialmente_paga", "contrato_assinado", "venda_aprovada"].includes(l.c.status)).reduce((a, l) => a + l.c.valor - l.c.valorPago, 0);
  return (
    <>
      <Cabecalho titulo={todas ? "Comissões comerciais" : "Meu extrato de comissões"} subtitulo="Comissões geradas na aprovação da venda; liberação proporcional ao recebimento do cliente e estorno em cancelamento." />
      {todas && (
        <form className="mb-4 flex gap-2">
          <select name="vendedor" defaultValue={vendedor ?? ""} className="input max-w-xs">
            <option value="">Todos os vendedores</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
          </select>
          <button className="btn-secundario">Filtrar / extrato</button>
        </form>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Kpi rotulo="Comissões (exceto canceladas)" valor={moeda(total)} />
        <Kpi rotulo="Provisionado a pagar" valor={moeda(provisionado)} />
        <Kpi rotulo="Pago" valor={moeda(pago)} destaque />
      </div>
      {linhas.length === 0 ? <Vazio>Nenhuma comissão. Elas são geradas quando a venda é aprovada.</Vazio> : (
        <div className="card overflow-x-auto !p-0">
          <table className="tabela min-w-[1100px]">
            <thead><tr><th>Proposta</th><th>Beneficiário</th><th>Regra / base</th><th className="num">Base</th><th className="num">%</th><th className="num">Comissão</th><th className="num">Recebido cliente</th><th className="num">Liberado</th><th className="num">Pago</th><th>Status</th>{todas && <th>Ações</th>}</tr></thead>
            <tbody>
              {linhas.map(({ c, codigo, propostaId, preco, cliente }) => {
                const lib = comissaoLiberada({ comissao: c.valor, preco: (preco as { precoFinal: number })?.precoFinal ?? 0, recebido: c.valorRecebidoCliente, pago: c.valorPago });
                return (
                  <tr key={c.id}>
                    <td><Link href={`/propostas/${propostaId}`} className="hover:text-laranja-500">{codigo}</Link><div className="text-xs text-suave">{cliente} · {data(c.criadoEm)}</div></td>
                    <td>{c.beneficiarioNome}</td>
                    <td>{c.regraNome}<div className="text-xs text-suave">{BASES_COMISSAO[c.base as keyof typeof BASES_COMISSAO]}</div></td>
                    <td className="num">{moeda(c.valorBase)}</td>
                    <td className="num">{c.percentual == null ? "fixa" : pct(c.percentual, 2)}</td>
                    <td className="num font-semibold">{moeda(c.valor)}</td>
                    <td className="num">{moeda(c.valorRecebidoCliente)}</td>
                    <td className="num">{moeda(lib.liberadoAcumulado)}</td>
                    <td className="num">{moeda(c.valorPago)}</td>
                    <td><Selo cor={COR[c.status]}>{STATUS_COMISSAO[c.status as keyof typeof STATUS_COMISSAO]}</Selo></td>
                    {todas && (
                      <td>
                        {c.status !== "cancelada" && c.status !== "paga" && (
                          <form action={atualizarComissao} className="flex flex-wrap items-center gap-1">
                            <input type="hidden" name="id" value={c.id} />
                            {c.status === "venda_aprovada" && <button name="acao" value="contrato" className="btn-secundario !px-2 !py-1 text-xs">Contrato assinado</button>}
                            {c.status === "contrato_assinado" && <button name="acao" value="provisionar" className="btn-secundario !px-2 !py-1 text-xs">Provisionar</button>}
                            <input name="recebido" placeholder="Recebido R$" className="input !w-28 !py-1 text-xs" />
                            <button name="acao" value="recebimento" className="btn-secundario !px-2 !py-1 text-xs">Registrar recebimento</button>
                            {lib.aPagar > 0 && <button name="acao" value="pagar" className="btn-primario !px-2 !py-1 text-xs">Pagar {moeda(lib.aPagar)}</button>}
                            <input name="retido" placeholder="% retido" className="input !w-20 !py-1 text-xs" />
                            <button name="acao" value="cancelar" className="btn-secundario !px-2 !py-1 text-xs text-red-600">Cancelar/estornar</button>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
