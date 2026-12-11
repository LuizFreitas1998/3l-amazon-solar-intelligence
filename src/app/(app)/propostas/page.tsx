import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Selo, SeloFicticio, Vazio } from "@/components/ui";
import { STATUS_COMERCIAL, STATUS_TECNICO } from "@/lib/domain";
import { moeda, num, data } from "@/lib/format";
import { Plus } from "lucide-react";

export default async function Propostas({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  await exigirSessao("propostas");
  const { aba } = await searchParams;
  const lista = await db
    .select({ p: schema.propostas, cliente: schema.clientes.nome, vendedor: schema.usuarios.nome })
    .from(schema.propostas)
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.propostas.clienteId))
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.propostas.vendedorId))
    .orderBy(desc(schema.propostas.atualizadoEm));
  const sufixo = aba ? `?aba=${aba}` : "";
  return (
    <>
      <Cabecalho
        titulo="Propostas e projetos"
        subtitulo={aba ? "Escolha a proposta para abrir diretamente na etapa selecionada." : "Cada proposta reúne dimensionamento, custos, precificação, viabilidade e documento."}
        acoes={<Link href="/propostas/nova" className="btn-primario"><Plus className="h-4 w-4" />Nova proposta</Link>}
      />
      {lista.length === 0 ? <Vazio>Nenhuma proposta ainda.</Vazio> : (
        <div className="card overflow-x-auto !p-0">
          <table className="tabela">
            <thead><tr><th>Código</th><th>Cliente</th><th>Tipo</th><th className="num">Potência</th><th className="num">Valor</th><th>Técnico</th><th>Comercial</th><th>Vendedor</th><th>Atualizada</th></tr></thead>
            <tbody>
              {lista.map(({ p, cliente, vendedor }) => {
                const dm = p.dimensionamento as { resultado?: { kwp?: number } } | null;
                const pr = p.precificacao as { precoFinal?: number } | null;
                return (
                  <tr key={p.id} className="hover:bg-surface-2">
                    <td><Link className="font-medium hover:text-laranja-500" href={`/propostas/${p.id}${sufixo}`}>{p.codigo}</Link> <span className="text-xs text-suave">v{p.versao}</span> {p.ficticio && <SeloFicticio />}</td>
                    <td>{cliente}</td>
                    <td>{p.tipoSistema === "on_grid" ? "On Grid" : "Off Grid"}</td>
                    <td className="num">{dm?.resultado?.kwp ? `${num(dm.resultado.kwp, 2)} kWp` : "—"}</td>
                    <td className="num">{moeda(pr?.precoFinal)}</td>
                    <td><Selo cor={STATUS_TECNICO[p.statusTecnico]?.cor}>{STATUS_TECNICO[p.statusTecnico]?.nome}</Selo></td>
                    <td><Selo cor={STATUS_COMERCIAL[p.statusComercial]?.cor}>{STATUS_COMERCIAL[p.statusComercial]?.nome}</Selo></td>
                    <td>{vendedor ?? "—"}</td>
                    <td>{data(p.atualizadoEm)}</td>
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
