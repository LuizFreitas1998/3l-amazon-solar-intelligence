"use client";
import { useMemo, useState, useTransition } from "react";
import { calcularProposta, type EstadoProposta, type EquipSel, type ResultadoProposta } from "@/lib/proposta";
import type { ResumoPreco } from "@/lib/redacao";

/** As mensagens do motor citam as abas da versão Claude; aqui o kit fica em Dimensionamento e os dados em Consumo e irradiação. */
const abasDestaVersao = (m: string) =>
  m
    .replace("Selecione o kit do sistema na aba Equipamentos (ele define o módulo e o inversor).", "Selecione o módulo e o inversor na aba Dimensionamento.")
    .replace("Preencha o consumo (aba Dados e consumo) para a plataforma sugerir o kit de menor preço.", "Preencha o consumo mensal na aba Consumo e irradiação.")
    .replace(/aba Equipamentos/g, "aba Dimensionamento")
    .replace(/aba Dados e consumo/g, "aba Consumo e irradiação");
import { MESES, DISPONIBILIDADE_KWH, type Perdas } from "@/lib/engine/ongrid";
import { TECNOLOGIAS_BATERIA, type Carga } from "@/lib/engine/offgrid";
import { CATEGORIAS, type BaseIncidencia, type CategoriaCusto, type Percentual } from "@/lib/engine/pricing";
import type { CalcStep } from "@/lib/engine/finance";
import { moeda, num, pct, int, anos, parseNum } from "@/lib/format";
import { CampoNum, CampoSel } from "./Campos";
import { CAMPOS_CUSTOS_INSTALACAO } from "@/lib/engine/bom";
import { GraficoConsumoGeracao, GraficoFluxo } from "./Graficos";
import { Aviso, Kpi } from "./ui";
import { salvarProposta } from "@/app/(app)/propostas/actions";
import { buscarIrradiacaoNasa } from "@/app/(app)/propostas/irradiacao";
import { Save, Trash2, Plus, CloudDownload } from "lucide-react";

export interface ItemCatalogo extends EquipSel {
  tipo: string;
  ficticio: boolean;
}

type Aba = "dados" | "dimensionamento" | "custos" | "precificacao" | "viabilidade" | "proposta";

export function EditorProposta(props: {
  id: number;
  estado: EstadoProposta;
  resultadoServidor: ResultadoProposta | null;
  precoServidor: ResumoPreco | null;
  catalogo: ItemCatalogo[];
  verCustos: boolean;
  editarTecnico: boolean;
  bloqueada: boolean;
  coordenadas: { lat: number | null; lng: number | null };
  condicoesPagamento: string;
  validadeDias: number;
  abaInicial?: string;
}) {
  const [e, setE] = useState<EstadoProposta>(props.estado);
  const [aba, setAba] = useState<Aba>((props.abaInicial as Aba) ?? "dados");
  const [cond, setCond] = useState(props.condicoesPagamento);
  const [validade, setValidade] = useState(props.validadeDias);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro" | "alerta"; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const [alterado, setAlterado] = useState(false);

  const r = useMemo(() => calcularProposta(e, { somenteTecnico: !props.verCustos }), [e, props.verCustos]);
  // Perfis sem acesso a custos veem preço e viabilidade oficiais (do servidor) até salvar.
  const preco = props.verCustos ? (r.precificacao ? { precoRecomendado: r.precificacao.precoRecomendado, precoFinal: r.precificacao.precoFinal, precoPorKwp: r.precificacao.precoPorKwp, abaixoDoMinimo: r.precificacao.precoFinal < r.precificacao.precoMinimo - 0.005 } : null) : props.precoServidor;
  const viab = props.verCustos ? r.viabilidade : props.resultadoServidor?.viabilidade;

  const up = (f: (x: EstadoProposta) => EstadoProposta) => {
    setE((x) => f(structuredClone(x)));
    setAlterado(true);
  };

  function salvar() {
    setMsg(null);
    iniciar(async () => {
      try {
        const res = await salvarProposta(props.id, e, cond, validade);
        if ("erro" in res && res.erro) setMsg({ tipo: "erro", texto: res.erro });
        else {
          setAlterado(false);
          setMsg(
            res.aguardandoAprovacao
              ? { tipo: "alerta", texto: `Versão ${res.versao} salva. Preço abaixo da margem mínima: enviada para aprovação da diretoria.` }
              : { tipo: "ok", texto: `Versão ${res.versao} salva e recalculada no servidor.` },
          );
        }
      } catch (err) {
        setMsg({ tipo: "erro", texto: err instanceof Error ? err.message : "Falha ao salvar." });
      }
    });
  }

  const abas: [Aba, string, boolean][] = [
    ["dados", "Consumo e irradiação", true],
    ["dimensionamento", "Dimensionamento", true],
    ["custos", "Composição de custos", props.verCustos],
    ["precificacao", "Precificação", true],
    ["viabilidade", "Viabilidade", true],
  ];
  const ro = !props.editarTecnico || props.bloqueada;

  return (
    <div>
      <div className="sticky top-[57px] z-10 -mx-4 mb-6 flex flex-wrap items-center gap-2 border-b border-borda bg-bg/90 px-4 py-2 backdrop-blur lg:-mx-8 lg:px-8">
        <div className="flex flex-1 flex-wrap gap-1">
          {abas.filter((a) => a[2]).map(([k, n]) => (
            <button key={k} onClick={() => setAba(k)} className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${aba === k ? "bg-marca-800 text-white dark:bg-laranja-500" : "text-suave hover:bg-surface-2"}`}>
              {n}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-sm">
          {r.kwp > 0 && <span className="hidden text-suave sm:inline"><b className="text-texto">{num(r.kwp, 2)} kWp</b> · {preco ? <b className="text-texto">{moeda(preco.precoFinal)}</b> : "—"}</span>}
          {!props.bloqueada && (
            <button onClick={salvar} disabled={salvando} className="btn-primario">
              <Save className="h-4 w-4" />{salvando ? "Salvando…" : alterado ? "Salvar nova versão" : "Salvar"}
            </button>
          )}
        </div>
      </div>
      {msg && <div className="mb-4"><Aviso tipo={msg.tipo}>{msg.texto}</Aviso></div>}
      {props.bloqueada && <div className="mb-4"><Aviso tipo="info">Venda aprovada: esta proposta está congelada. Para alterar, gere uma revisão.</Aviso></div>}
      {r.erros.length > 0 && (
        <div className="mb-4"><Aviso tipo="alerta"><b>Pendências:</b> {r.erros.map(abasDestaVersao).join(" ")}</Aviso></div>
      )}

      {aba === "dados" && <AbaDados e={e} up={up} ro={ro} coordenadas={props.coordenadas} setMsg={setMsg} />}
      {aba === "dimensionamento" && <AbaDimensionamento e={e} r={r} up={up} ro={ro} catalogo={props.catalogo} verCustos={props.verCustos} />}
      {aba === "custos" && props.verCustos && <AbaCustos e={e} r={r} up={up} ro={props.bloqueada} />}
      {aba === "precificacao" && <AbaPrecificacao e={e} r={r} up={up} verCustos={props.verCustos} preco={preco} ro={props.bloqueada} />}
      {aba === "viabilidade" && <AbaViabilidade e={e} v={viab ?? undefined} up={up} ro={props.bloqueada || !props.verCustos} capex={preco?.precoFinal ?? 0} />}

      <div className="card mt-6 grid gap-4 md:grid-cols-3">
        <label className="md:col-span-2 block">
          <span className="rotulo">Condições de pagamento (aparecem na proposta)</span>
          <textarea className="input min-h-16" value={cond} disabled={props.bloqueada} onChange={(ev) => { setCond(ev.target.value); setAlterado(true); }} />
        </label>
        <CampoNum rotulo="Validade da proposta" unidade="dias" valor={validade} casas={0} onChange={(v) => { setValidade(Math.round(v)); setAlterado(true); }} desabilitado={props.bloqueada} />
      </div>
    </div>
  );
}

type Up = (f: (x: EstadoProposta) => EstadoProposta) => void;
type SetMsg = (m: { tipo: "ok" | "erro" | "alerta"; texto: string } | null) => void;

/** Converte tarifas sem tributos (como na resolução da ANEEL ou na fatura) em tarifas com ICMS, PIS e COFINS "por dentro". */
function CalculadoraTarifa({ onAplicar }: { onAplicar: (tarifa: number, fioB: number) => void }) {
  const [v, setV] = useState({ te: 0, tusd: 0, fioB: 0, icms: 0, pis: 0, cofins: 0 });
  const trib = v.icms + v.pis + v.cofins;
  const ok = trib < 1 && v.te + v.tusd > 0;
  const tarifa = ok ? (v.te + v.tusd) / (1 - trib) : 0;
  const fioB = ok ? v.fioB / (1 - trib) : 0;
  const c = (k: keyof typeof v, rot: string, pctg = false) => <CampoNum rotulo={rot} unidade={pctg ? "%" : "R$/kWh"} percentual={pctg} casas={pctg ? 2 : 5} valor={v[k]} onChange={(n) => setV((o) => ({ ...o, [k]: n }))} />;
  return (
    <details className="mt-3 rounded-xl border border-borda p-3">
      <summary className="cursor-pointer text-sm font-medium">Calcular a tarifa com tributos a partir de TE, TUSD, ICMS, PIS e COFINS</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {c("te", "TE sem tributos")}{c("tusd", "TUSD sem tributos")}{c("fioB", "Fio B sem tributos")}{c("icms", "ICMS", true)}{c("pis", "PIS", true)}{c("cofins", "COFINS", true)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <span>Tarifa com tributos: <b>{ok ? num(tarifa, 5) : "—"}</b> R$/kWh · Fio B com tributos: <b>{ok ? num(fioB, 5) : "—"}</b> R$/kWh</span>
        <button type="button" className="btn-secundario !py-1 text-xs" disabled={!ok} onClick={() => onAplicar(Number(tarifa.toFixed(5)), Number(fioB.toFixed(5)))}>Usar estes valores</button>
      </div>
      <p className="mt-2 text-xs text-suave">Fórmula: (TE + TUSD) ÷ (1 − ICMS − PIS − COFINS). Bandeiras tarifárias não estão incluídas.</p>
    </details>
  );
}

function PreencherTodos({ onAplicar, casas }: { onAplicar: (v: number) => void; casas: number }) {
  const [v, setV] = useState("");
  const aplicar = () => {
    const n = parseNum(v);
    if (Number.isFinite(n) && n >= 0) { onAplicar(casas === 0 ? Math.round(n) : n); setV(""); }
  };
  return (
    <div className="flex items-center gap-1 text-xs">
      <span className="text-suave">Mesmo valor nos 12 meses:</span>
      <input className="input !w-24 !py-1 text-xs" inputMode="decimal" value={v} placeholder="média" onChange={(ev) => setV(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); aplicar(); } }} />
      <button type="button" className="btn-secundario !px-2 !py-1 text-xs" onClick={aplicar}>Aplicar</button>
    </div>
  );
}

function Grade12({ titulo, valores, onChange, unidade, ro, casas = 2 }: { titulo: string; valores: number[]; onChange: (i: number, v: number) => void; unidade: string; ro?: boolean; casas?: number }) {
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div className="text-sm font-semibold">{titulo} <span className="font-normal text-suave">({unidade})</span></div>
        {!ro && <PreencherTodos casas={casas} onAplicar={(v) => MESES.forEach((_, i) => onChange(i, v))} />}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {MESES.map((m, i) => (
          <CampoNum key={m} rotulo={m} valor={valores[i]} casas={casas} onChange={(v) => onChange(i, v)} desabilitado={ro} />
        ))}
      </div>
    </div>
  );
}

function AbaDados({ e, up, ro, coordenadas, setMsg }: { e: EstadoProposta; up: Up; ro: boolean; coordenadas: { lat: number | null; lng: number | null }; setMsg: SetMsg }) {
  const [buscando, iniciar] = useTransition();
  const [lat, setLat] = useState(coordenadas.lat);
  const [lng, setLng] = useState(coordenadas.lng);
  function nasa() {
    if (lat == null || lng == null) return setMsg({ tipo: "erro", texto: "Informe latitude e longitude." });
    iniciar(async () => {
      const res = await buscarIrradiacaoNasa(lat, lng);
      if (!res.irradiacao) setMsg({ tipo: "erro", texto: res.erro ?? "Falha na consulta." });
      else {
        up((x) => ({ ...x, irradiacao: res.irradiacao }));
        setMsg({ tipo: "ok", texto: "Irradiação importada da NASA POWER (plano horizontal). Ajuste para o plano dos módulos se necessário." });
      }
    });
  }
  return (
    <div className="space-y-6">
      {e.tipo === "on_grid" ? (
        <div className="card space-y-4">
          <Grade12 titulo="Consumo mensal" unidade="kWh" casas={0} valores={e.consumoMensal} ro={ro} onChange={(i, v) => up((x) => { x.consumoMensal[i] = v; return x; })} />
          <p className="text-xs text-suave">Consumo médio {int(e.consumoMensal.reduce((a, b) => a + b, 0) / 12)} kWh/mês · anual {int(e.consumoMensal.reduce((a, b) => a + b, 0))} kWh</p>
        </div>
      ) : (
        <Aviso tipo="info">No Off Grid o dimensionamento usa o perfil de cargas (aba Dimensionamento), não o consumo da conta.</Aviso>
      )}
      <div className="card space-y-4">
        <Grade12 titulo="Irradiação (HSP) no plano dos módulos" unidade="kWh/m²/dia" valores={e.irradiacao.hsp} ro={ro} onChange={(i, v) => up((x) => { x.irradiacao.hsp[i] = v; return x; })} />
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block"><span className="rotulo">Fonte dos dados</span>
            <input className="input" value={e.irradiacao.fonte} disabled={ro} placeholder="Ex.: CRESESB SunData v3.0, estação X" onChange={(ev) => up((x) => { x.irradiacao.fonte = ev.target.value; return x; })} /></label>
          <label className="block"><span className="rotulo">Período de referência</span>
            <input className="input" value={e.irradiacao.referencia} disabled={ro} placeholder="Ex.: média 2001–2020" onChange={(ev) => up((x) => { x.irradiacao.referencia = ev.target.value; return x; })} /></label>
          <label className="block"><span className="rotulo">Data de atualização</span>
            <input className="input" type="date" value={e.irradiacao.atualizadoEm} disabled={ro} onChange={(ev) => up((x) => { x.irradiacao.atualizadoEm = ev.target.value; return x; })} /></label>
        </div>
        {e.irradiacao.ficticio && <Aviso tipo="alerta">Valores de irradiação ilustrativos (dados fictícios de demonstração). Substitua por dados do CRESESB ou NASA POWER antes de enviar ao cliente.</Aviso>}
        <div className="flex flex-wrap items-end gap-3 border-t border-borda pt-4">
          <CampoNum rotulo="Latitude" valor={lat} onChange={setLat} className="w-36" />
          <CampoNum rotulo="Longitude" valor={lng} onChange={setLng} className="w-36" />
          <button className="btn-secundario" onClick={nasa} disabled={ro || buscando}><CloudDownload className="h-4 w-4" />{buscando ? "Consultando…" : "Importar da NASA POWER"}</button>
          <span className="text-xs text-suave">API pública da NASA, sem credencial; requer acesso de rede do servidor. CRESESB SunData não oferece API: consulte o site e digite os valores.</span>
        </div>
      </div>
      {e.tipo === "on_grid" && (
        <div className="card">
          <div className="mb-3 text-sm font-semibold">Tarifa e enquadramento regulatório</div>
          <div className="grid gap-3 md:grid-cols-4">
            <CampoNum rotulo="Tarifa com tributos" unidade="R$/kWh" valor={e.onGrid.tarifaKwh} onChange={(v) => up((x) => { x.onGrid.tarifaKwh = v; return x; })} desabilitado={ro} />
            <CampoNum rotulo="TUSD Fio B com tributos" unidade="R$/kWh" valor={e.onGrid.fioBKwh} onChange={(v) => up((x) => { x.onGrid.fioBKwh = v; return x; })} desabilitado={ro} />
            <CampoNum rotulo="Iluminação pública" unidade="R$/mês" valor={e.onGrid.cip} onChange={(v) => up((x) => { x.onGrid.cip = v; return x; })} desabilitado={ro} />
            <CampoSel rotulo="Tipo de ligação" valor={e.onGrid.tipoLigacao} opcoes={[["monofasico", "Monofásico (30 kWh)"], ["bifasico", "Bifásico (50 kWh)"], ["trifasico", "Trifásico (100 kWh)"]]} onChange={(v) => up((x) => { x.onGrid.tipoLigacao = v; return x; })} />
            <CampoSel rotulo="Enquadramento (Lei 14.300)" valor={e.onGrid.enquadramento} opcoes={[["GD2", "GD II – protocolo após 07/01/2023"], ["GD1", "GD I – direito adquirido até 2045"]]} onChange={(v) => up((x) => { x.onGrid.enquadramento = v; return x; })} />
            <CampoNum rotulo="Ano de início da operação" valor={e.onGrid.anoInicio} casas={0} onChange={(v) => up((x) => { x.onGrid.anoInicio = Math.round(v); return x; })} desabilitado={ro} />
          </div>
          {!ro && <CalculadoraTarifa onAplicar={(t, f) => up((x) => { x.onGrid.tarifaKwh = t; x.onGrid.fioBKwh = f; return x; })} />}
          <p className="mt-2 text-xs text-suave">Fio B sobre a energia compensada (GD II): 15 % em 2023, 30 % em 2024, 45 % em 2025, 60 % em 2026, 75 % em 2027, 90 % em 2028; a partir de 2029 usa a premissa definida em Viabilidade.</p>
        </div>
      )}
    </div>
  );
}

type TipoEquip = "modulo" | "inversor" | "bateria";

function SelEquip({ rotulo, tipos, tipoEquip, sel, catalogo, onSel, ro, verCustos }: { rotulo: string; tipos: string[]; tipoEquip: TipoEquip; sel?: EquipSel; catalogo: ItemCatalogo[]; onSel: (e: EquipSel) => void; ro: boolean; verCustos: boolean }) {
  const lista = catalogo.filter((c) => tipos.includes(c.tipo));
  const manual = Boolean(sel?.manual);
  const valorSel = manual ? "manual" : (sel?.id ?? "");
  const vazio: Record<TipoEquip, EquipSel> = {
    modulo: { descricao: "", custo: 0, potenciaWp: 0, areaM2: 0, manual: true },
    inversor: { descricao: "", custo: 0, potenciaKw: 0, manual: true },
    bateria: { descricao: "", custo: 0, capacidadeKwh: 0, tensaoV: 0, manual: true },
  };
  const campo = (k: keyof EquipSel, v: unknown) => sel && onSel({ ...sel, [k]: v });
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="rotulo">{rotulo}</span>
        <select className="input" value={valorSel} disabled={ro} onChange={(ev) => {
          if (ev.target.value === "manual") return onSel(sel?.manual ? sel : { ...vazio[tipoEquip] });
          const it = lista.find((c) => c.id === Number(ev.target.value));
          if (it) onSel({ ...it, manual: false });
        }}>
          <option value="" disabled>Selecione</option>
          <option value="manual">Digitar dados manualmente</option>
          {lista.length > 0 && <optgroup label="Banco de equipamentos">
            {lista.map((c) => (
              <option key={c.id} value={c.id}>{c.descricao}{verCustos ? ` · ${moeda(c.custo)}` : ""}{c.ficticio ? " (fictício)" : ""}</option>
            ))}
          </optgroup>}
        </select>
      </label>
      {manual && sel && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-borda p-3">
          <label className="col-span-2 block"><span className="rotulo">Descrição (fabricante e modelo)</span>
            <input className="input" value={sel.descricao} disabled={ro} onChange={(ev) => campo("descricao", ev.target.value)} /></label>
          {tipoEquip === "modulo" && <>
            <CampoNum rotulo="Potência" unidade="Wp" casas={0} valor={sel.potenciaWp} desabilitado={ro} onChange={(v) => campo("potenciaWp", v)} />
            <CampoNum rotulo="Área do módulo" unidade="m²" casas={2} valor={sel.areaM2} desabilitado={ro} onChange={(v) => campo("areaM2", v)} />
          </>}
          {tipoEquip === "inversor" && <CampoNum rotulo="Potência nominal AC" unidade="kW" casas={2} valor={sel.potenciaKw} desabilitado={ro} onChange={(v) => campo("potenciaKw", v)} />}
          {tipoEquip === "bateria" && <>
            <CampoNum rotulo="Capacidade" unidade="kWh" casas={2} valor={sel.capacidadeKwh} desabilitado={ro} onChange={(v) => campo("capacidadeKwh", v)} />
            <CampoNum rotulo="Tensão nominal" unidade="V" casas={1} valor={sel.tensaoV} desabilitado={ro} onChange={(v) => campo("tensaoV", v)} />
          </>}
          <CampoNum rotulo="Garantia" unidade="anos" casas={0} valor={sel.garantiaAnos ?? 0} desabilitado={ro} onChange={(v) => campo("garantiaAnos", v)} />
          {verCustos
            ? <CampoNum rotulo="Custo unitário com impostos e frete" unidade="R$" casas={2} valor={sel.custo} desabilitado={ro} onChange={(v) => campo("custo", v)} />
            : <p className="col-span-2 text-xs text-suave">O custo deste item é informado por quem tem acesso a custos (diretoria, financeiro ou administração).</p>}
        </div>
      )}
    </div>
  );
}

function Memoria({ passos }: { passos: CalcStep[] }) {
  return (
    <details className="card">
      <summary className="cursor-pointer text-sm font-semibold">Memória de cálculo ({passos.length} passos)</summary>
      <table className="tabela mt-3">
        <thead><tr><th>Grandeza</th><th>Fórmula / premissa</th><th className="num">Valor</th></tr></thead>
        <tbody>
          {passos.map((p, i) => (
            <tr key={i}>
              <td className="font-medium">{p.label}</td>
              <td className="font-mono text-xs text-suave">{p.formula}</td>
              <td className="num whitespace-nowrap">{p.value == null ? "—" : typeof p.value === "number" ? `${num(p.value, Math.abs(p.value) < 10 ? 4 : 2)}${p.unit ? ` ${p.unit}` : ""}` : p.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function AbaDimensionamento({ e, r, up, ro, catalogo, verCustos }: { e: EstadoProposta; r: ResultadoProposta; up: Up; ro: boolean; catalogo: ItemCatalogo[]; verCustos: boolean }) {
  const perdas: [keyof Perdas, string][] = [["temperatura", "Temperatura"], ["sujeira", "Sujeira"], ["sombreamento", "Sombreamento"], ["cabeamento", "Cabeamento"], ["inversor", "Inversor"], ["mismatch", "Mismatch"], ["indisponibilidade", "Indisponibilidade"]];
  const og = r.onGrid;
  const off = r.offGrid;
  return (
    <div className="space-y-6">
      <div className="card grid items-start gap-3 md:grid-cols-3">
        <SelEquip rotulo="Módulo fotovoltaico" tipoEquip="modulo" tipos={["modulo"]} sel={e.equipamentos.modulo} catalogo={catalogo} ro={ro} verCustos={verCustos} onSel={(m) => up((x) => { x.equipamentos.modulo = m; return x; })} />
        <SelEquip tipoEquip="inversor" rotulo={e.tipo === "on_grid" ? "Inversor" : "Inversor Off Grid / híbrido"} tipos={e.tipo === "on_grid" ? ["inversor_string", "microinversor", "inversor_hibrido"] : ["inversor_offgrid", "inversor_hibrido"]} sel={e.equipamentos.inversor} catalogo={catalogo} ro={ro} verCustos={verCustos} onSel={(m) => up((x) => { x.equipamentos.inversor = m; return x; })} />
        {e.tipo === "off_grid" && <SelEquip rotulo="Bateria" tipoEquip="bateria" tipos={["bateria"]} sel={e.equipamentos.bateria} catalogo={catalogo} ro={ro} verCustos={verCustos} onSel={(m) => up((x) => { x.equipamentos.bateria = m; return x; })} />}
      </div>

      <div className="card">
        <div className="mb-3 text-sm font-semibold">Perdas do sistema (ajuste manual)</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {perdas.map(([k, n]) => (
            <CampoNum key={k} rotulo={n} unidade="%" percentual casas={2} valor={e.onGrid.perdas[k]} desabilitado={ro} onChange={(v) => up((x) => { x.onGrid.perdas[k] = v; return x; })} />
          ))}
        </div>
      </div>

      {e.tipo === "on_grid" ? (
        <div className="card grid gap-3 md:grid-cols-5">
          <CampoNum rotulo="Atendimento do consumo" unidade="%" percentual casas={1} valor={e.onGrid.percentualCompensacao} desabilitado={ro} onChange={(v) => up((x) => { x.onGrid.percentualCompensacao = v; return x; })} />
          <CampoNum rotulo="Relação DC/AC alvo" valor={e.onGrid.relacaoDcAcAlvo} desabilitado={ro} onChange={(v) => up((x) => { x.onGrid.relacaoDcAcAlvo = v; return x; })} />
          <CampoNum rotulo="Simultaneidade" unidade="%" percentual casas={1} valor={e.onGrid.simultaneidade} desabilitado={ro} dica="Fração da geração consumida no instante em que é gerada (autoconsumo). Premissa sem curva de carga medida." onChange={(v) => up((x) => { x.onGrid.simultaneidade = v; return x; })} />
          <CampoNum rotulo="Fator de ocupação de área" valor={e.onGrid.fatorOcupacaoArea} desabilitado={ro} onChange={(v) => up((x) => { x.onGrid.fatorOcupacaoArea = v; return x; })} />
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input type="checkbox" checked={e.onGrid.descontarDisponibilidade} disabled={ro} onChange={(ev) => up((x) => { x.onGrid.descontarDisponibilidade = ev.target.checked; return x; })} />
            Descontar custo de disponibilidade ({DISPONIBILIDADE_KWH[e.onGrid.tipoLigacao]} kWh)
          </label>
          <div className="md:col-span-5 flex flex-wrap gap-2">
            {[0.5, 0.7, 0.8, 0.9, 1, 1.1].map((p) => (
              <button key={p} disabled={ro} className={`btn-secundario !py-1 text-xs ${Math.abs(e.onGrid.percentualCompensacao - p) < 1e-6 ? "!border-laranja-500 text-laranja-600" : ""}`} onClick={() => up((x) => { x.onGrid.percentualCompensacao = p; return x; })}>
                Simular {Math.round(p * 100)} %
              </button>
            ))}
          </div>
        </div>
      ) : (
        <AbaCargas e={e} up={up} ro={ro} />
      )}

      {og && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi rotulo="Potência instalada" valor={`${num(og.kwpInstalado, 2)} kWp`} detalhe={`necessária ${num(og.kwpNecessario, 2)} kWp · referência ${num(og.kwpReferencia, 2)} kWp`} destaque />
            <Kpi rotulo="Módulos × inversores" valor={`${og.numeroModulos} × ${og.numeroInversores}`} detalhe={`AC ${num(og.potenciaAcKw, 1)} kW · DC/AC ${num(og.relacaoDcAc, 2)}`} />
            <Kpi rotulo="Geração anual" valor={`${int(og.geracaoAnual)} kWh`} detalhe={`${int(og.geracaoAnual / 12)} kWh/mês · ${int(og.produtividade)} kWh/kWp · PR ${pct(og.pr)}`} />
            <Kpi rotulo="Economia (ano 1)" valor={moeda(og.balanco.totais.economia)} detalhe={`${moeda(og.economiaMensalMedia)}/mês · conta residual ${moeda(og.contaResidualMedia)}/mês`} />
            <Kpi rotulo="Área necessária" valor={`${num(og.areaNecessaria, 1)} m²`} />
            <Kpi rotulo="Autoconsumo" valor={`${int(og.balanco.totais.autoconsumo)} kWh`} detalhe="energia consumida instantaneamente" />
            <Kpi rotulo="Injetada / compensada" valor={`${int(og.balanco.totais.injetada)} / ${int(og.balanco.totais.compensada)} kWh`} detalhe={`créditos ao fim do ano: ${int(og.balanco.creditoFinal)} kWh`} />
            <Kpi rotulo="Fio B no ano 1" valor={pct(og.pctFioBAno1, 0)} detalhe={`${e.onGrid.enquadramento} · ${e.onGrid.anoInicio}`} />
          </div>
          {og.alertas.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
          <div className="card"><div className="mb-2 text-sm font-semibold">Consumo × geração estimada</div><GraficoConsumoGeracao consumo={e.consumoMensal} geracao={og.geracaoMensal} /></div>
          <div className="card overflow-x-auto !p-0">
            <table className="tabela">
              <thead><tr><th>Mês</th><th className="num">Consumo</th><th className="num">Geração</th><th className="num">Autoconsumo</th><th className="num">Injetada</th><th className="num">Compensada</th><th className="num">Créditos</th><th className="num">Conta sem FV</th><th className="num">Conta com FV</th><th className="num">Economia</th></tr></thead>
              <tbody>
                {og.balanco.meses.map((m) => (
                  <tr key={m.mes}><td>{m.mes}</td><td className="num">{int(m.consumo)}</td><td className="num">{int(m.geracao)}</td><td className="num">{int(m.autoconsumo)}</td><td className="num">{int(m.injetada)}</td><td className="num">{int(m.compensada)}</td><td className="num">{int(m.creditoFinal)}</td><td className="num">{moeda(m.contaSemSolar)}</td><td className="num">{moeda(m.contaComSolar)}</td><td className="num font-semibold">{moeda(m.economia)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <Memoria passos={og.memoria} />
        </>
      )}
      {off && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi rotulo="Consumo diário" valor={`${num(off.consumoDiarioKwh, 2)} kWh`} detalhe={`essencial ${num(off.consumoDiarioEssencialKwh, 2)} · noturno ${num(off.consumoNoturnoKwh, 2)} kWh`} destaque />
            <Kpi rotulo="Potência FV" valor={`${num(off.kwpInstalado, 2)} kWp`} detalhe={`${off.numeroModulos} módulos · necessária ${num(off.kwpNecessario, 2)} kWp`} />
            <Kpi rotulo="Banco de baterias" valor={`${num(off.baterias.capacidadeTotalKwh, 1)} kWh`} detalhe={`${off.baterias.total} un (${off.baterias.emSerie}S × ${off.baterias.strings}P) · útil ${num(off.capacidadeUtilKwh, 1)} kWh`} />
            <Kpi rotulo="Inversor" valor={`${num(off.potenciaInversorKw, 1)} kW`} detalhe={`${off.inversores} un · pico ${num(off.potenciaPicoW / 1000, 2)} kW`} />
            <Kpi rotulo="Potência simultânea" valor={`${num(off.potenciaSimultaneaW / 1000, 2)} kW`} detalhe={`instalada ${num(off.potenciaInstaladaW / 1000, 2)} kW`} />
            <Kpi rotulo="Controlador de carga" valor={`${int(off.correnteControladorA)} A`} detalhe={`descarga máx. ${int(off.correnteMaxDescargaA)} A · carga máx. ${int(off.correnteMaxCargaA)} A`} />
            <Kpi rotulo="Tempo de recarga" valor={off.tempoRecargaH ? `${num(off.tempoRecargaH, 1)} h de sol pleno` : "—"} />
            <Kpi rotulo="Gerador auxiliar" valor={off.necessitaGerador ? "Recomendado" : "Não necessário"} detalhe={`DoD ${pct(off.dod, 0)} · eficiência ${pct(off.eficiencia, 0)}`} />
          </div>
          {off.alertas.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
          <Memoria passos={off.memoria} />
        </>
      )}
    </div>
  );
}

function AbaCargas({ e, up, ro }: { e: EstadoProposta; up: Up; ro: boolean }) {
  const nova: Carga = { nome: "", quantidade: 1, potenciaW: 100, horasDia: 4, simultaneidade: 1, fatorPartida: 1, essencial: true, fracaoNoturna: 0.5 };
  const set = (i: number, k: keyof Carga, v: unknown) => up((x) => { (x.offGrid.cargas[i] as unknown as Record<string, unknown>)[k] = v; return x; });
  return (
    <div className="space-y-4">
      <div className="card overflow-x-auto">
        <div className="mb-3 text-sm font-semibold">Perfil de cargas</div>
        <table className="tabela min-w-[900px]">
          <thead><tr><th>Equipamento</th><th>Qtd.</th><th>Potência (W)</th><th>Horas/dia</th><th>Simult. (%)</th><th>Partida (×)</th><th>Noturno (%)</th><th>Essencial</th><th className="num">kWh/dia</th><th /></tr></thead>
          <tbody>
            {e.offGrid.cargas.map((c, i) => (
              <tr key={i}>
                <td><input className="input" value={c.nome} disabled={ro} onChange={(ev) => set(i, "nome", ev.target.value)} /></td>
                <td className="w-20"><CampoNum valor={c.quantidade} casas={0} onChange={(v) => set(i, "quantidade", v)} desabilitado={ro} /></td>
                <td className="w-24"><CampoNum valor={c.potenciaW} onChange={(v) => set(i, "potenciaW", v)} desabilitado={ro} /></td>
                <td className="w-20"><CampoNum valor={c.horasDia} onChange={(v) => set(i, "horasDia", v)} desabilitado={ro} /></td>
                <td className="w-20"><CampoNum valor={c.simultaneidade} percentual casas={0} onChange={(v) => set(i, "simultaneidade", v)} desabilitado={ro} /></td>
                <td className="w-20"><CampoNum valor={c.fatorPartida} onChange={(v) => set(i, "fatorPartida", v)} desabilitado={ro} /></td>
                <td className="w-20"><CampoNum valor={c.fracaoNoturna} percentual casas={0} onChange={(v) => set(i, "fracaoNoturna", v)} desabilitado={ro} /></td>
                <td className="text-center"><input type="checkbox" checked={c.essencial} disabled={ro} onChange={(ev) => set(i, "essencial", ev.target.checked)} /></td>
                <td className="num">{num((c.quantidade * c.potenciaW * c.horasDia) / 1000, 2)}</td>
                <td><button disabled={ro} className="text-red-500" onClick={() => up((x) => { x.offGrid.cargas.splice(i, 1); return x; })} aria-label="Remover"><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button disabled={ro} className="btn-secundario mt-3" onClick={() => up((x) => { x.offGrid.cargas.push({ ...nova }); return x; })}><Plus className="h-4 w-4" />Adicionar carga</button>
      </div>
      <div className="card grid gap-3 md:grid-cols-5">
        <CampoNum rotulo="Dias de autonomia" valor={e.offGrid.diasAutonomia} onChange={(v) => up((x) => { x.offGrid.diasAutonomia = v; return x; })} desabilitado={ro} />
        <CampoSel rotulo="Tecnologia de bateria" valor={e.offGrid.tecnologia} opcoes={Object.entries(TECNOLOGIAS_BATERIA).map(([k, t]) => [k as never, `${t.nome} (DoD ${Math.round(t.dod * 100)} %)`])} onChange={(v) => up((x) => { x.offGrid.tecnologia = v; return x; })} />
        <CampoSel rotulo="Tensão do banco" valor={String(e.offGrid.tensaoBancoV) as "48"} opcoes={[["12", "12 V"], ["24", "24 V"], ["48", "48 V"]]} onChange={(v) => up((x) => { x.offGrid.tensaoBancoV = Number(v); return x; })} />
        <CampoNum rotulo="Margem do inversor" valor={e.offGrid.margemInversor} onChange={(v) => up((x) => { x.offGrid.margemInversor = v; return x; })} desabilitado={ro} />
        <CampoNum rotulo="Surto do inversor (×)" valor={e.offGrid.inversorSurto} onChange={(v) => up((x) => { x.offGrid.inversorSurto = v; return x; })} desabilitado={ro} />
      </div>
    </div>
  );
}

function AbaCustos({ e, r, up, ro }: { e: EstadoProposta; r: ResultadoProposta; up: Up; ro: boolean }) {
  const p = e.parametrosCustos;
  const campos = CAMPOS_CUSTOS_INSTALACAO.map((c) => [c.chave, c.rotulo, c.unidade, c.percentual] as const);

  const pr = r.precificacao;
  return (
    <div className="space-y-6">
      <div className="card">
        <div className="mb-1 text-sm font-semibold">Custos de instalação desta proposta</div>
        <p className="mb-3 text-xs text-suave">Copiados das premissas da empresa (Configurações → Custos de instalação) quando a proposta foi criada. Alterações aqui valem só para esta proposta.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {campos.map(([k, n, u, ehPct]) => (
            <CampoNum key={k} rotulo={n} unidade={u} percentual={ehPct} casas={2} valor={p[k]} desabilitado={ro} onChange={(v) => up((x) => { x.parametrosCustos[k] = v; return x; })} />
          ))}
        </div>
      </div>
      <div className="card overflow-x-auto !p-0">
        <div className="px-5 pt-4 text-sm font-semibold">Lista de materiais e serviços (BOM)</div>
        <table className="tabela mt-2">
          <thead><tr><th>Categoria</th><th>Descrição</th><th className="num">Qtd.</th><th>Un.</th><th className="num">Unitário</th><th className="num">Total</th></tr></thead>
          <tbody>
            {r.itens.map((it, i) => (
              <tr key={i}><td className="text-xs text-suave">{CATEGORIAS[it.categoria].nome}</td><td>{it.descricao}</td><td className="num">{num(it.quantidade, 2)}</td><td>{it.unidade}</td><td className="num">{moeda(it.custoUnitario)}</td><td className="num">{moeda(it.quantidade * it.custoUnitario)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <div className="mb-3 text-sm font-semibold">Itens adicionais (materiais AC, infraestrutura, adequações, serviços)</div>
        {e.itensAdicionais.map((it, i) => (
          <div key={i} className="mb-2 grid grid-cols-12 items-end gap-2">
            <label className="col-span-3 block"><span className="rotulo">Categoria</span>
              <select className="input" value={it.categoria} disabled={ro} onChange={(ev) => up((x) => { x.itensAdicionais[i].categoria = ev.target.value as CategoriaCusto; return x; })}>
                {Object.entries(CATEGORIAS).map(([k, c]) => <option key={k} value={k}>{c.nome}</option>)}
              </select></label>
            <label className="col-span-4 block"><span className="rotulo">Descrição</span>
              <input className="input" value={it.descricao} disabled={ro} onChange={(ev) => up((x) => { x.itensAdicionais[i].descricao = ev.target.value; return x; })} /></label>
            <CampoNum className="col-span-1" rotulo="Qtd." valor={it.quantidade} onChange={(v) => up((x) => { x.itensAdicionais[i].quantidade = v; return x; })} desabilitado={ro} />
            <label className="col-span-1 block"><span className="rotulo">Un.</span>
              <input className="input" value={it.unidade} disabled={ro} onChange={(ev) => up((x) => { x.itensAdicionais[i].unidade = ev.target.value; return x; })} /></label>
            <CampoNum className="col-span-2" rotulo="Custo unit. (R$)" valor={it.custoUnitario} casas={2} onChange={(v) => up((x) => { x.itensAdicionais[i].custoUnitario = v; return x; })} desabilitado={ro} />
            <button disabled={ro} className="col-span-1 pb-2 text-red-500" onClick={() => up((x) => { x.itensAdicionais.splice(i, 1); return x; })} aria-label="Remover"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button disabled={ro} className="btn-secundario" onClick={() => up((x) => { x.itensAdicionais.push({ categoria: "materiais_ac", descricao: "", quantidade: 1, unidade: "un", custoUnitario: 0 }); return x; })}><Plus className="h-4 w-4" />Adicionar item</button>
      </div>
      {pr && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pr.custoPorCategoria.map((c) => <Kpi key={c.categoria} rotulo={c.nome} valor={moeda(c.valor)} detalhe={c.tipo === "direto" ? "custo direto" : "custo indireto"} />)}
          <Kpi rotulo="Contingência" valor={moeda(pr.contingencia)} detalhe={`${pct(e.comercial.contingencia)} do direto`} />
          <Kpi rotulo="Custo total" valor={moeda(pr.custoTotal)} detalhe={pr.custoPorKwp ? `${moeda(pr.custoPorKwp)}/kWp · ${moeda(pr.custoPorKwp / 1000)}/Wp` : undefined} destaque />
        </div>
      )}
    </div>
  );
}

function AbaPrecificacao({ e, r, up, verCustos, preco, ro }: { e: EstadoProposta; r: ResultadoProposta; up: Up; verCustos: boolean; preco: ResumoPreco | null; ro: boolean }) {
  const pr = r.precificacao;
  const negociado = (
    <CampoNum rotulo="Preço final negociado (vazio = recomendado)" unidade="R$" casas={2} valor={e.comercial.precoNegociado ?? null} desabilitado={ro} onChange={(v) => up((x) => { x.comercial.precoNegociado = v > 0 ? v : null; return x; })} />
  );
  if (!verCustos) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Kpi rotulo="Preço recomendado" valor={moeda(preco?.precoRecomendado)} />
          <Kpi rotulo="Preço final" valor={moeda(preco?.precoFinal)} destaque />
          <Kpi rotulo="Preço por kWp" valor={moeda(preco?.precoPorKwp)} />
        </div>
        <div className="card max-w-md">{negociado}<p className="mt-2 text-xs text-suave">Os custos internos e margens são restritos ao seu perfil. Salve para recalcular o preço no servidor.</p></div>
        {preco?.abaixoDoMinimo && <Aviso tipo="alerta">O preço está abaixo da margem mínima da diretoria. A proposta fica aguardando aprovação.</Aviso>}
      </div>
    );
  }
  const setPct = (i: number, k: keyof Percentual, v: unknown) => up((x) => { (x.comercial.percentuais[i] as unknown as Record<string, unknown>)[k] = v; return x; });
  const d = pr?.dre;
  return (
    <div className="space-y-6">
      <div className="card grid gap-3 md:grid-cols-5">
        <CampoNum rotulo="Margem líquida desejada" unidade="%" percentual casas={2} valor={e.comercial.margemDesejada} desabilitado={ro} onChange={(v) => up((x) => { x.comercial.margemDesejada = v; return x; })} />
        <CampoNum rotulo="Margem mínima (diretoria)" unidade="%" percentual casas={2} valor={e.comercial.margemMinima} desabilitado={ro} onChange={(v) => up((x) => { x.comercial.margemMinima = v; return x; })} />
        <CampoNum rotulo="Parcela de serviços no preço" unidade="%" percentual casas={1} valor={e.comercial.parcelaServicos} desabilitado={ro} onChange={(v) => up((x) => { x.comercial.parcelaServicos = v; return x; })} />
        <CampoNum rotulo="Contingência" unidade="% do direto" percentual casas={2} valor={e.comercial.contingencia} desabilitado={ro} onChange={(v) => up((x) => { x.comercial.contingencia = v; return x; })} />
        <CampoNum rotulo="Comissões fixas" unidade="R$" casas={2} valor={e.comercial.comissoesFixas} desabilitado={ro} onChange={(v) => up((x) => { x.comercial.comissoesFixas = v; return x; })} />
      </div>
      <div className="card overflow-x-auto">
        <div className="mb-1 text-sm font-semibold">Tributos, comissões e taxas por base de incidência</div>
        <p className="mb-3 text-xs text-suave">Cada percentual incide apenas sobre a sua base: receita total, parcela de serviços (ex.: ISS), parcela de materiais (ex.: ICMS) ou lucro (ex.: IRPJ/CSLL no lucro real). Configure conforme o regime tributário e a natureza da operação.</p>
        <table className="tabela min-w-[700px]">
          <thead><tr><th>Nome</th><th>Tipo</th><th>Base</th><th>Alíquota (%)</th><th className="num">Efetiva s/ preço</th><th /></tr></thead>
          <tbody>
            {e.comercial.percentuais.map((p, i) => (
              <tr key={i}>
                <td><input className="input" value={p.nome} disabled={ro} onChange={(ev) => setPct(i, "nome", ev.target.value)} /></td>
                <td><select className="input" value={p.tipo} disabled={ro} onChange={(ev) => setPct(i, "tipo", ev.target.value)}><option value="tributo">Tributo</option><option value="comissao">Comissão</option><option value="cartao">Taxa de cartão</option><option value="financeiro">Custo financeiro</option></select></td>
                <td><select className="input" value={p.base} disabled={ro} onChange={(ev) => setPct(i, "base", ev.target.value as BaseIncidencia)}><option value="receita">Receita total</option><option value="servicos">Parcela de serviços</option><option value="materiais">Parcela de materiais</option><option value="lucro">Lucro</option></select></td>
                <td className="w-28"><CampoNum valor={p.aliquota} percentual casas={2} desabilitado={ro} onChange={(v) => setPct(i, "aliquota", v)} /></td>
                <td className="num">{p.base === "lucro" ? "sobre o lucro" : pct(p.base === "receita" ? p.aliquota : p.base === "servicos" ? p.aliquota * e.comercial.parcelaServicos : p.aliquota * (1 - e.comercial.parcelaServicos), 2)}</td>
                <td><button disabled={ro} className="text-red-500" onClick={() => up((x) => { x.comercial.percentuais.splice(i, 1); return x; })} aria-label="Remover"><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button disabled={ro} className="btn-secundario mt-3" onClick={() => up((x) => { x.comercial.percentuais.push({ nome: "Novo", tipo: "tributo", aliquota: 0, base: "receita" }); return x; })}><Plus className="h-4 w-4" />Adicionar</button>
      </div>
      {pr && d && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi rotulo="Preço mínimo" valor={moeda(pr.precoMinimo)} detalhe={`margem ${pct(e.comercial.margemMinima)}`} />
            <Kpi rotulo="Preço recomendado" valor={moeda(pr.precoRecomendado)} detalhe={`margem ${pct(e.comercial.margemDesejada)}`} />
            <Kpi rotulo="Preço final" valor={moeda(pr.precoFinal)} detalhe={pr.descontoSobreRecomendado > 0.0001 ? `desconto de ${pct(pr.descontoSobreRecomendado)}` : undefined} destaque />
            <Kpi rotulo="Preço por kWp" valor={moeda(pr.precoPorKwp)} detalhe={pr.precoPorKwp ? `${moeda(pr.precoPorKwp / 1000)}/Wp` : undefined} />
          </div>
          <div className="card max-w-md">{negociado}</div>
          {pr.alertas.map((a) => <Aviso key={a} tipo="erro">{a}</Aviso>)}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card">
              <div className="mb-2 text-sm font-semibold">Demonstração de resultado do projeto (3L Amazon)</div>
              <table className="tabela">
                <tbody>
                  {[
                    ["Receita bruta", d.receitaBruta], ["(−) Tributos sobre a receita", -d.deducoes], ["= Receita líquida", d.receitaLiquida],
                    ["(−) Custo direto", -d.custoDireto], ["(−) Comissões", -d.comissoes], ["(−) Taxas e custos financeiros", -d.outrosVariaveis],
                    ["= Margem de contribuição", d.margemContribuicao], ["(−) Custos indiretos", -d.custoIndireto], ["= Lucro antes de IR/CSLL", d.lucroAntesTributosLucro],
                    ["(−) Tributos sobre o lucro", -d.tributosLucro], ["= Lucro líquido", d.lucroLiquido],
                  ].map(([n, v]) => (
                    <tr key={n as string} className={(n as string).startsWith("=") ? "font-semibold" : ""}><td>{n}</td><td className="num">{moeda(v as number)}</td><td className="num text-xs text-suave">{pct((v as number) / d.receitaBruta)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid content-start gap-4 sm:grid-cols-2">
              <Kpi rotulo="Margem bruta" valor={pct(d.margemBruta)} />
              <Kpi rotulo="Margem de contribuição" valor={pct(d.margemContribuicaoPct)} />
              <Kpi rotulo="Margem líquida" valor={pct(d.margemLiquida)} destaque />
              <Kpi rotulo="Markup" valor={num(d.markup, 3)} detalhe="preço ÷ custo total" />
              <Kpi rotulo="Lucro" valor={moeda(d.lucroLiquido)} />
              <Kpi rotulo="Custo direto / indireto" valor={`${moeda(pr.custoDireto)}`} detalhe={`indireto ${moeda(pr.custoIndireto)}`} />
            </div>
          </div>
          <Memoria passos={pr.memoria} />
        </>
      )}
    </div>
  );
}

function AbaViabilidade({ e, v, up, ro, capex }: { e: EstadoProposta; v?: ResultadoProposta["viabilidade"]; up: Up; ro: boolean; capex: number }) {
  const p = e.premissas;
  const set = (k: keyof typeof p) => (x: number) => up((s) => { (s.premissas as unknown as Record<string, number>)[k] = x; return s; });
  return (
    <div className="space-y-6">
      <div className="card">
        <div className="mb-3 text-sm font-semibold">Premissas (retorno financeiro do cliente)</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <CampoNum rotulo="Horizonte" unidade="anos" casas={0} valor={p.horizonteAnos} onChange={set("horizonteAnos")} desabilitado={ro} />
          <CampoNum rotulo="Reajuste tarifário" unidade="% a.a." percentual casas={2} valor={p.reajusteTarifario} onChange={set("reajusteTarifario")} desabilitado={ro} />
          <CampoNum rotulo="Inflação (OPEX)" unidade="% a.a." percentual casas={2} valor={p.inflacao} onChange={set("inflacao")} desabilitado={ro} />
          <CampoNum rotulo="TMA / desconto" unidade="% a.a." percentual casas={2} valor={p.tma} onChange={set("tma")} desabilitado={ro} />
          <CampoNum rotulo="Degradação ano 1" unidade="%" percentual casas={2} valor={p.degradacaoAno1} onChange={set("degradacaoAno1")} desabilitado={ro} />
          <CampoNum rotulo="Degradação anual" unidade="% a.a." percentual casas={2} valor={p.degradacaoAnual} onChange={set("degradacaoAnual")} desabilitado={ro} />
          <CampoNum rotulo="OPEX (manutenção + seguro)" unidade="% CAPEX/ano" percentual casas={2} valor={p.opexAnualPct} onChange={set("opexAnualPct")} desabilitado={ro} />
          <CampoNum rotulo="Troca do inversor no ano" casas={0} valor={p.substituicaoInversorAno} onChange={set("substituicaoInversorAno")} desabilitado={ro} />
          <CampoNum rotulo="Valor residual" unidade="% CAPEX" percentual casas={1} valor={p.valorResidualPct} onChange={set("valorResidualPct")} desabilitado={ro} />
          <CampoNum rotulo="Fio B a partir de 2029" unidade="%" percentual casas={0} valor={p.fioBPos2028} onChange={set("fioBPos2028")} desabilitado={ro} dica="Premissa: a regra pós-2028 depende de valoração da ANEEL." />
          <CampoNum rotulo="Fator de emissão" unidade="tCO₂/MWh" casas={4} valor={p.fatorEmissaoTco2Mwh} onChange={set("fatorEmissaoTco2Mwh")} desabilitado={ro} />
          {e.tipo === "off_grid" && <CampoNum rotulo="Custo evitado (ex.: diesel)" unidade="R$/kWh" valor={e.offGrid.custoEvitadoKwh} onChange={(x) => up((s) => { s.offGrid.custoEvitadoKwh = x; return s; })} desabilitado={ro} />}
        </div>
        <p className="mt-2 text-xs text-suave">CAPEX = preço final da proposta ({moeda(capex)}). Fator de emissão: {p.fonteFatorEmissao}</p>
      </div>
      {!v ? (
        <Aviso tipo="info">{e.tipo === "off_grid" ? "Informe o custo da alternativa evitada (ex.: gerador a diesel, em R$/kWh) para calcular a viabilidade do Off Grid." : "Complete o dimensionamento, a tarifa e a precificação para calcular a viabilidade."}</Aviso>
      ) : (
        <>
          {v.mensagens.map((m) => <Aviso key={m} tipo="alerta">{m}</Aviso>)}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi rotulo="Payback simples" valor={anos(v.paybackSimples)} destaque />
            <Kpi rotulo="Payback descontado" valor={anos(v.paybackDescontado)} />
            <Kpi rotulo="TIR" valor={v.tir == null ? "Inexistente" : pct(v.tir)} detalhe={`TIRM ${v.tirm == null ? "—" : pct(v.tirm)}`} />
            <Kpi rotulo="VPL" valor={moeda(v.vpl)} detalhe={`à TMA de ${pct(p.tma)}`} />
            <Kpi rotulo="ROI" valor={pct(v.roi)} detalhe={`IL ${num(v.indiceLucratividade, 2)} · B/C ${num(v.beneficioCusto, 2)}`} />
            <Kpi rotulo="LCOE" valor={`${moeda(v.lcoe)}/kWh`} />
            <Kpi rotulo="Economia" valor={`${moeda(v.economiaMensalAno1)}/mês`} detalhe={`ano 1 ${moeda(v.economiaAno1)} · acumulada ${moeda(v.economiaAcumulada)}`} />
            <Kpi rotulo="CO₂ evitado" valor={`${num(v.co2EvitadoT, 1)} t`} detalhe={`${int(v.geracaoTotal / 1000)} MWh renováveis em ${p.horizonteAnos} anos`} />
          </div>
          <div className="card"><div className="mb-2 text-sm font-semibold">Fluxo de caixa do cliente</div><GraficoFluxo linhas={v.fluxos} capex={capex} /></div>
          <div className="card overflow-x-auto !p-0">
            <table className="tabela">
              <thead><tr><th>Ano</th><th className="num">Geração (kWh)</th><th className="num">Fio B</th><th className="num">Economia</th><th className="num">OPEX</th><th className="num">Substituições</th><th className="num">Fluxo</th><th className="num">Acumulado</th><th className="num">Descontado acum.</th></tr></thead>
              <tbody>
                {v.fluxos.map((l) => (
                  <tr key={l.ano}><td>{l.ano} <span className="text-xs text-suave">({l.anoCalendario})</span></td><td className="num">{int(l.geracao)}</td><td className="num">{pct(l.pctFioB, 0)}</td><td className="num">{moeda(l.economia)}</td><td className="num">{moeda(l.opex)}</td><td className="num">{moeda(l.substituicoes)}</td><td className="num">{moeda(l.fluxo)}</td><td className={`num ${l.acumulado >= 0 ? "text-emerald-600" : ""}`}>{moeda(l.acumulado)}</td><td className="num">{moeda(l.acumuladoDescontado)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <Memoria passos={v.memoria} />
        </>
      )}
    </div>
  );
}
