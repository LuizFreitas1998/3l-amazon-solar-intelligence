import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Aviso } from "@/components/ui";
import { criarProposta } from "../actions";

export default async function NovaProposta({ searchParams }: { searchParams: Promise<{ cliente?: string; conta?: string; tipo?: string }> }) {
  await exigirSessao("dimensionamento");
  const sp = await searchParams;
  const [clientes, contas] = await Promise.all([
    db.select({ id: schema.clientes.id, nome: schema.clientes.nome }).from(schema.clientes).orderBy(asc(schema.clientes.nome)),
    db.select({ id: schema.contasEnergia.id, clienteId: schema.contasEnergia.clienteId, referencia: schema.contasEnergia.referencia, cliente: schema.clientes.nome })
      .from(schema.contasEnergia).innerJoin(schema.clientes, eq(schema.clientes.id, schema.contasEnergia.clienteId))
      .where(eq(schema.contasEnergia.status, "validada")),
  ]);
  return (
    <>
      <Cabecalho titulo="Nova proposta" subtitulo="Escolha o cliente, o tipo de sistema e, para On Grid, a conta de energia validada." />
      <form action={criarProposta} className="card grid max-w-3xl gap-4 md:grid-cols-2">
        <label className="block"><span className="rotulo">Cliente *</span>
          <select name="clienteId" required defaultValue={sp.cliente ?? ""} className="input">
            <option value="" disabled>Selecione</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select></label>
        <label className="block"><span className="rotulo">Tipo de sistema *</span>
          <select name="tipo" defaultValue={sp.tipo ?? "on_grid"} className="input">
            <option value="on_grid">On Grid (conectado à rede)</option>
            <option value="off_grid">Off Grid (isolado, com baterias)</option>
          </select></label>
        <label className="block md:col-span-2"><span className="rotulo">Conta de energia validada (On Grid)</span>
          <select name="contaId" defaultValue={sp.conta ?? ""} className="input">
            <option value="">Sem conta (digitar consumo manualmente)</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.cliente} · {c.referencia ?? `conta #${c.id}`}</option>)}
          </select></label>
        <div className="md:col-span-2"><Aviso tipo="info">Somente contas validadas podem alimentar o dimensionamento. Híbrido, Zero Grid e BESS estão previstos para a Fase 2.</Aviso></div>
        <div className="md:col-span-2 flex justify-end"><button className="btn-primario">Criar e dimensionar</button></div>
      </form>
    </>
  );
}
