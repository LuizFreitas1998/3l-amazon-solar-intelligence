import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { Cabecalho, Selo, SeloFicticio, Vazio } from "@/components/ui";
import { moeda, num, data, pct } from "@/lib/format";
import { salvarEquipamento, importarCsv } from "./actions";

const TIPOS_EQUIP: Record<string, string> = {
  modulo: "Módulo fotovoltaico", inversor_string: "Inversor string", microinversor: "Microinversor", inversor_hibrido: "Inversor híbrido",
  inversor_offgrid: "Inversor Off Grid", bateria: "Bateria", bess: "Sistema BESS", estrutura: "Estrutura", cabo: "Cabo solar",
  conector: "Conector", string_box: "String box", disjuntor: "Disjuntor", dps: "DPS", quadro: "Quadro elétrico", medidor: "Medidor",
  transformador: "Transformador", zero_export: "Controlador Zero Export",
};

export default async function Equipamentos({ searchParams }: { searchParams: Promise<{ editar?: string; tipo?: string }> }) {
  const s = await exigirSessao("equipamentos");
  const verCustos = pode(s.perfil, "custos");
  const { editar, tipo } = await searchParams;
  const lista = await db.select().from(schema.equipamentos).where(tipo ? eq(schema.equipamentos.tipo, tipo) : undefined).orderBy(asc(schema.equipamentos.tipo), asc(schema.equipamentos.fabricante));
  const ed = editar ? lista.find((e) => e.id === Number(editar)) : undefined;
  const hist = ed ? await db.select().from(schema.historicoPrecos).where(eq(schema.historicoPrecos.equipamentoId, ed.id)).orderBy(desc(schema.historicoPrecos.registradoEm)).limit(8) : [];
  const esp = (ed?.especificacoes ?? {}) as Record<string, number>;
  const campo = (k: string, r: string, u?: string) => (
    <label key={k} className="block"><span className="rotulo">{r}{u && <span className="opacity-60"> ({u})</span>}</span><input name={k} defaultValue={esp[k] != null ? String(esp[k]).replace(".", ",") : ""} className="input" inputMode="decimal" /></label>
  );
  return (
    <>
      <Cabecalho titulo="Banco de equipamentos" subtitulo="Biblioteca técnica e comercial. Custos de aquisição visíveis apenas para perfis autorizados." />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2 space-y-4">
          <form className="flex gap-2">
            <select name="tipo" defaultValue={tipo ?? ""} className="input max-w-xs"><option value="">Todos os tipos</option>{Object.entries(TIPOS_EQUIP).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <button className="btn-secundario">Filtrar</button>
          </form>
          {lista.length === 0 ? <Vazio>Nenhum equipamento cadastrado.</Vazio> : (
            <div className="card overflow-x-auto !p-0">
              <table className="tabela">
                <thead><tr><th>Equipamento</th><th>Tipo</th><th>Principal</th>{verCustos && <th className="num">Custo</th>}<th>Garantia</th><th>Atualizado</th></tr></thead>
                <tbody>
                  {lista.map((e) => {
                    const sp = e.especificacoes as Record<string, number>;
                    const principal = sp.potenciaWp ? `${num(sp.potenciaWp, 0)} Wp` : sp.capacidadeKwh ? `${num(sp.capacidadeKwh, 2)} kWh · ${num(sp.tensaoV, 0)} V` : sp.potenciaKw ? `${num(sp.potenciaKw, 1)} kW` : "—";
                    return (
                      <tr key={e.id} className="hover:bg-surface-2">
                        <td><a href={`?editar=${e.id}${tipo ? `&tipo=${tipo}` : ""}`} className="font-medium hover:text-laranja-500">{e.fabricante} {e.modelo}</a> {e.ficticio && <SeloFicticio />} {!e.disponivel && <Selo cor="vermelho">Indisponível</Selo>}<div className="text-xs text-suave">{e.sku ?? ""} {e.fornecedor ? `· ${e.fornecedor}` : ""}</div></td>
                        <td>{TIPOS_EQUIP[e.tipo] ?? e.tipo}</td>
                        <td>{principal}</td>
                        {verCustos && <td className="num">{moeda(e.precoCusto)}</td>}
                        <td>{e.garantiaAnos ? `${num(e.garantiaAnos, 0)} anos` : "—"}</td>
                        <td>{data(e.atualizadoEm)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="space-y-6">
          <form action={salvarEquipamento} className="card grid grid-cols-2 gap-3" key={ed?.id ?? "novo"}>
            <div className="col-span-2 font-semibold">{ed ? "Editar equipamento" : "Novo equipamento"}</div>
            {ed && <input type="hidden" name="id" value={ed.id} />}
            <label className="col-span-2 block"><span className="rotulo">Tipo</span><select name="tipo" defaultValue={ed?.tipo ?? "modulo"} className="input">{Object.entries(TIPOS_EQUIP).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            <label className="block"><span className="rotulo">Fabricante</span><input name="fabricante" defaultValue={ed?.fabricante} className="input" required /></label>
            <label className="block"><span className="rotulo">Modelo</span><input name="modelo" defaultValue={ed?.modelo} className="input" required /></label>
            <label className="block"><span className="rotulo">SKU</span><input name="sku" defaultValue={ed?.sku ?? ""} className="input" /></label>
            <label className="block"><span className="rotulo">Fornecedor</span><input name="fornecedor" defaultValue={ed?.fornecedor ?? ""} className="input" /></label>
            {campo("potenciaWp", "Potência módulo", "Wp")}{campo("areaM2", "Área módulo", "m²")}
            {campo("voc", "Voc", "V")}{campo("isc", "Isc", "A")}
            {campo("potenciaKw", "Potência inversor", "kW")}{campo("mppts", "MPPTs")}
            {campo("vmaxDc", "Tensão máx. DC", "V")}{campo("imaxMppt", "Corrente máx./MPPT", "A")}
            {campo("capacidadeKwh", "Capacidade bateria", "kWh")}{campo("tensaoV", "Tensão bateria", "V")}
            {verCustos && <label className="block"><span className="rotulo">Preço de aquisição (R$)</span><input name="precoCusto" defaultValue={ed ? String(ed.precoCusto).replace(".", ",") : ""} className="input" inputMode="decimal" /></label>}
            {verCustos && <label className="block"><span className="rotulo">Impostos não recuperáveis (%)</span><input name="impostosPct" defaultValue={ed ? String(ed.impostosPct * 100).replace(".", ",") : "0"} className="input" /></label>}
            {verCustos && <label className="block"><span className="rotulo">Frete (%)</span><input name="fretePct" defaultValue={ed ? String(ed.fretePct * 100).replace(".", ",") : "0"} className="input" /></label>}
            <label className="block"><span className="rotulo">Prazo de entrega (dias)</span><input name="prazoEntregaDias" defaultValue={ed?.prazoEntregaDias ?? ""} className="input" /></label>
            <label className="block"><span className="rotulo">Garantia (anos)</span><input name="garantiaAnos" defaultValue={ed?.garantiaAnos ?? ""} className="input" /></label>
            <label className="col-span-2 block"><span className="rotulo">Certificações</span><input name="certificacoes" defaultValue={ed?.certificacoes ?? ""} className="input" placeholder="Ex.: INMETRO, IEC 61215" /></label>
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" name="disponivel" defaultChecked={ed?.disponivel ?? true} />Disponível para novos projetos</label>
            {!verCustos && <p className="col-span-2 text-xs text-suave">Preços de aquisição são mantidos por Compras/Diretoria.</p>}
            <button className="btn-primario col-span-2">Salvar</button>
          </form>
          {ed && verCustos && hist.length > 0 && (
            <div className="card text-sm"><div className="mb-2 font-semibold">Histórico de preços</div>
              <ul className="space-y-1">{hist.map((h, i) => <li key={h.id} className="flex justify-between"><span>{data(h.registradoEm)}</span><span>{moeda(h.preco)} {i < hist.length - 1 && hist[i + 1].preco ? <span className="text-xs text-suave">({pct(h.preco / hist[i + 1].preco - 1)})</span> : null}</span></li>)}</ul>
            </div>
          )}
          {verCustos && (
            <form action={importarCsv} className="card space-y-2 text-sm">
              <div className="font-semibold">Importar catálogo (CSV)</div>
              <p className="text-xs text-suave break-words [overflow-wrap:anywhere]">Separador “;”. Colunas: tipo;fabricante;modelo;sku;fornecedor;preco;garantia_anos;potencia_wp;area_m2;potencia_kw;capacidade_kwh;tensao_v. Importação por API de fornecedores depende de credenciais (Fase 3).</p>
              <input type="file" name="arquivo" accept=".csv,text/csv" className="input" />
              <button className="btn-secundario">Importar</button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
