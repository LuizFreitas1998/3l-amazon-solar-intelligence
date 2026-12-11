import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Selo, Vazio } from "@/components/ui";
import { derivadosConta, type DadosConta } from "@/lib/domain";
import { dataHora, num, moeda } from "@/lib/format";
import { Plus } from "lucide-react";

export default async function Contas() {
  await exigirSessao("contas");
  const lista = await db
    .select({ c: schema.contasEnergia, cliente: schema.clientes.nome })
    .from(schema.contasEnergia)
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.contasEnergia.clienteId))
    .orderBy(desc(schema.contasEnergia.criadoEm));
  return (
    <>
      <Cabecalho
        titulo="Contas de energia"
        subtitulo="Upload do documento original, leitura e validação campo a campo antes do dimensionamento."
        acoes={<Link href="/contas/nova" className="btn-primario"><Plus className="h-4 w-4" />Nova conta</Link>}
      />
      {lista.length === 0 ? <Vazio>Nenhuma conta cadastrada.</Vazio> : (
        <div className="card overflow-x-auto !p-0">
          <table className="tabela">
            <thead><tr><th>Cliente</th><th>Referência</th><th className="num">Consumo médio</th><th className="num">Valor</th><th>Origem</th><th>Status</th><th>Enviada em</th></tr></thead>
            <tbody>
              {lista.map(({ c, cliente }) => {
                const d = c.dados as DadosConta;
                const der = derivadosConta(d);
                return (
                  <tr key={c.id} className="hover:bg-surface-2">
                    <td><Link className="font-medium hover:text-laranja-500" href={`/contas/${c.id}`}>{cliente}</Link></td>
                    <td>{c.referencia ?? "—"}</td>
                    <td className="num">{num(der.medio, 0)} kWh</td>
                    <td className="num">{moeda(d.valorTotal)}</td>
                    <td>{c.origem === "ia" ? <Selo cor="azul">IA</Selo> : <Selo>Manual</Selo>}</td>
                    <td><Selo cor={c.status === "validada" ? "verde" : "laranja"}>{c.status === "validada" ? "Validada" : "Pendente de validação"}</Selo></td>
                    <td>{dataHora(c.criadoEm)}</td>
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
