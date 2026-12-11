import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Aviso } from "@/components/ui";
import { criarProposta } from "../actions";
import { CamposNovaProposta } from "@/components/CamposNovaProposta";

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
      <Cabecalho titulo="Nova proposta" subtitulo="Escolha o cliente e o tipo de sistema. O dimensionamento é preenchido manualmente na tela seguinte." />
      <form action={criarProposta} className="card grid max-w-3xl gap-4 md:grid-cols-2">
        <CamposNovaProposta clientes={clientes} contas={contas} inicial={sp} />
        <div className="md:col-span-2"><Aviso tipo="info">Na tela seguinte você digita consumo mensal, irradiação (HSP), tarifa, equipamentos e perdas. Fatura e leitura por IA são opcionais: se escolher uma conta validada, o consumo e a tarifa vêm preenchidos e podem ser editados. Híbrido, Zero Grid e BESS estão previstos para a Fase 2.</Aviso></div>
        <div className="md:col-span-2 flex justify-end"><button className="btn-primario">Criar e dimensionar</button></div>
      </form>
    </>
  );
}
