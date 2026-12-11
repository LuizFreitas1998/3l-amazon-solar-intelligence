import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Aviso } from "@/components/ui";
import { FormConta } from "@/components/FormConta";
import { criarConta } from "../actions";
import { iaDisponivel } from "@/lib/ai/conta";

export default async function NovaConta({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  await exigirSessao("contas");
  const ia = await iaDisponivel();
  const { cliente } = await searchParams;
  const [clientes, ucs] = await Promise.all([
    db.select({ id: schema.clientes.id, nome: schema.clientes.nome }).from(schema.clientes).orderBy(asc(schema.clientes.nome)),
    db.select().from(schema.unidadesConsumidoras),
  ]);
  return (
    <>
      <Cabecalho titulo="Nova conta de energia" subtitulo="Anexe a fatura (PDF, JPG, PNG ou foto do celular) e preencha ou revise os campos." />
      <form action={criarConta} className="space-y-6">
        <div className="card grid gap-4 md:grid-cols-3">
          <div>
            <label className="rotulo">Cliente *</label>
            <select name="clienteId" defaultValue={cliente ?? ""} required className="input">
              <option value="" disabled>Selecione</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="rotulo">Unidade consumidora</label>
            <select name="ucId" className="input">
              <option value="">—</option>
              {ucs.map((u) => <option key={u.id} value={u.id}>UC {u.numero} ({clientes.find((c) => c.id === u.clienteId)?.nome})</option>)}
            </select>
          </div>
          <div>
            <label className="rotulo">Documento original</label>
            <input type="file" name="arquivo" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" capture="environment" className="input" />
          </div>
          <div className="md:col-span-3">
            {ia ? (
              <div className="space-y-2"><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="lerIA" defaultChecked className="h-4 w-4 accent-laranja-500" />Ler o documento automaticamente com IA ao salvar</label><Aviso tipo="info">A IA transcreve os campos da fatura anexada; nada é calculado por ela. Os dados extraídos ficam pendentes até você conferir e validar.</Aviso></div>
            ) : (
              <Aviso tipo="alerta"><b>Leitura automática por IA: depende de credencial.</b> Cadastre a chave da Anthropic em Configurações → Integrações para habilitar. Até lá, preencha os campos manualmente; o documento original fica arquivado.</Aviso>
            )}
          </div>
        </div>
        <FormConta dados={{ historico: [] }}>
          <button className="btn-primario w-full">Salvar conta</button>
        </FormConta>
      </form>
    </>
  );
}
