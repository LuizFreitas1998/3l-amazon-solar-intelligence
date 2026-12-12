import { useMemo, useState, type ReactNode } from "react";
import { CotacaoKitFornecedores, KitsFornecedores } from "./cotacao-kit";
import { calcularProposta, nomeTipoSistema, nomeTelhado, TELHADOS, type TipoTelhado, type EquipSel, type EstadoProposta, type ResultadoProposta } from "@/lib/proposta";
import { CAMPOS_CUSTOS_INSTALACAO, parametrosCustosVazios, custosKitVazios } from "@/lib/engine/bom";
import { TECNOLOGIAS_BATERIA, type Carga } from "@/lib/engine/offgrid";
import { CATEGORIAS, type CategoriaCusto } from "@/lib/engine/pricing";
import { DISPONIBILIDADE_KWH } from "@/lib/engine/ongrid";
import { useEstado, salvar, excluir, temIA, temDownloads, lerContaIA, baixar, type Proposta, type TipoEquip } from "./store";
import { STATUS, resumir, comissaoPrevista, tarifaComTributos, comercialAtual, premissasAtuais } from "./negocio";
import { N, T, S, Kpi, Aviso, Selo, BarrasMensais, FluxoAcumulado, moeda, num, int, pct, anos, useToast, Confirmar } from "./ui";
import { gerarPdf } from "./pdf";
import { useAcesso, nomePapel } from "./acesso";
import { CamposKit, CamposIndiretos } from "./custos-ui";
import { grupos as gruposRef, refPorId } from "./referencia";
import { useMunicipios, buscarMunicipio, irradiacaoDe, type Municipio } from "./municipios";
import { UFS } from "@/lib/domain";

type Aba = "dados" | "equip" | "cargas" | "custos" | "resultado" | "venda";
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export function EditorProposta({ id, voltar }: { id: string; voltar: () => void }) {
  const st = useEstado();
  const original = st.propostas[id];
  const [rasc, setRasc] = useState<Proposta | null>(() => (original ? structuredClone(original) : null));
  const [aba, setAba] = useState<Aba>("dados");
  const [salvando, setSalvando] = useState(false);
  const [apagar, setApagar] = useState(false);
  const toast = useToast();
  const res = useMemo(() => (rasc ? calcularProposta(rasc.estado) : null), [rasc]);
  // A proposta recém-criada (ou aberta por link) pode chegar do armazenamento depois da tela.
  if (!rasc && original) setRasc(structuredClone(original));

  if (!rasc || !res) {
    return (
      <section className="pagina">
        <Aviso tipo="alerta">{st.status === "carregando" ? "Carregando proposta…" : "Proposta não encontrada. Ela pode ter sido excluída."}</Aviso>
        <button className="sec" onClick={voltar}>
          Voltar às propostas
        </button>
      </section>
    );
  }
  const e = rasc.estado;
  const ro = !st.podeEscrever;
  const alterado = JSON.stringify(original ? { ...original, resumo: null } : null) !== JSON.stringify({ ...rasc, resumo: null });
  const set = (f: (e: EstadoProposta) => void) =>
    setRasc((p) => {
      const n = structuredClone(p!);
      f(n.estado);
      return n;
    });
  const setP = (f: (p: Proposta) => void) =>
    setRasc((p) => {
      const n = structuredClone(p!);
      f(n);
      return n;
    });

  async function gravar() {
    if (!rasc || !res) return;
    if (rasc.statusComercial === "aprovada" && original?.statusComercial !== "aprovada" && res.erros.length) {
      toast.erro("Resolva as pendências antes de aprovar a venda.");
      return;
    }
    if (rasc.statusComercial === "aprovada" && original?.statusComercial !== "aprovada" && !st.perm.aprovarVenda) {
      toast.erro("Seu usuário não pode aprovar vendas. Peça ao administrador.");
      return;
    }
    if ((e.comercial.precoNegociado ?? null) !== (original?.estado.comercial.precoNegociado ?? null) && !st.perm.editarPreco) {
      toast.erro("Seu usuário não pode alterar o preço negociado.");
      return;
    }
    if (rasc.statusComercial === "aprovada" && res.precificacao && res.precificacao.dre.margemLiquida < e.comercial.margemMinima && !st.verCustos) {
      toast.erro("Margem abaixo da mínima: a aprovação depende de quem tem acesso a custos.");
      return;
    }
    setSalvando(true);
    try {
      const n: Proposta = { ...rasc, resumo: resumir(res), atualizadoEm: new Date().toISOString(), versao: (original?.versao ?? 0) + 1 };
      await salvar("propostas", n);
      setRasc(structuredClone(n));
      toast.ok("Proposta salva.");
    } catch (err) {
      toast.erro(err);
    } finally {
      setSalvando(false);
    }
  }

  const cliente = st.clientes[rasc.clienteId];
  const abas: [Aba, string][] = [
    ["dados", "Dados e consumo"],
    ["equip", "Equipamentos"],
    ...(e.tipo !== "on_grid" ? ([["cargas", e.tipo === "hibrido" ? "Cargas de backup" : "Cargas"]] as [Aba, string][]) : []),
    ...(st.verCustos ? ([["custos", "Custos e preço"]] as [Aba, string][]) : []),
    ["resultado", "Resultado"],
    ["venda", "Venda e documentos"],
  ];

  return (
    <section className="pagina editor">
      {toast.el}
      {apagar && (
        <Confirmar
          texto={`Excluir a proposta ${rasc.codigo}? Esta ação não pode ser desfeita.`}
          onNao={() => setApagar(false)}
          onSim={async () => {
            try {
              await excluir("propostas", rasc.id);
              voltar();
            } catch (err) {
              toast.erro(err);
              setApagar(false);
            }
          }}
        />
      )}
      <header className="cab-editor">
        <div>
          <button className="link" onClick={voltar}>
            ← Propostas
          </button>
          <h1>
            {rasc.codigo} <Selo cor={STATUS[rasc.statusComercial]?.cor ?? "cinza"}>{STATUS[rasc.statusComercial]?.nome}</Selo>
            {rasc.ficticio && <Selo cor="cinza">Exemplo fictício</Selo>}
          </h1>
          <p className="sub">
            {cliente?.nome ?? "Cliente removido"} · {nomeTipoSistema(e.tipo)}{e.telhado ? ` · telhado ${nomeTelhado(e.telhado).split(" (")[0].toLowerCase()}` : ""} · versão {original?.versao ?? 1}
          </p>
        </div>
        <div className="acoes">
          {alterado && <span className="pendente">Alterações não salvas</span>}
          {!ro && st.perm.excluir && (
            <button className="sec" onClick={() => setApagar(true)}>
              Excluir
            </button>
          )}
          {!ro && (
            <button onClick={gravar} disabled={salvando || !alterado}>
              {salvando ? "Salvando…" : "Salvar proposta"}
            </button>
          )}
        </div>
      </header>
      {ro && <Aviso>Acesso somente leitura: você pode consultar e simular, mas não salvar.</Aviso>}

      <div className="duas">
        <div className="principal">
          <nav className="abas" role="tablist">
            {abas.map(([k, t]) => (
              <button key={k} role="tab" aria-selected={aba === k} className={aba === k ? "on" : ""} onClick={() => setAba(k)}>
                {t}
              </button>
            ))}
          </nav>
          {aba === "dados" && <AbaDados e={e} set={set} p={rasc} setP={setP} />}
          {aba === "equip" && <AbaEquip e={e} set={set} verCustos={st.verCustos} res={res} codigo={rasc.codigo} />}
          {aba === "cargas" && <AbaCargas e={e} set={set} />}
          {aba === "custos" && st.verCustos && <AbaCustos e={e} set={set} res={res} codigo={rasc?.codigo} />}
          {aba === "resultado" && <AbaResultado e={e} res={res} verCustos={st.verCustos} />}
          {aba === "venda" && <AbaVenda p={rasc} setP={setP} res={res} verCustos={st.verCustos} toast={toast} alterado={alterado} />}
        </div>
        <Resumo e={e} res={res} verCustos={st.verCustos} irPara={setAba} />
      </div>
    </section>
  );
}

function Resumo({ e, res, verCustos, irPara }: { e: EstadoProposta; res: ResultadoProposta; verCustos: boolean; irPara: (a: Aba) => void }) {
  const p = res.precificacao;
  const v = res.viabilidade;
  const abaixo = p && p.dre.margemLiquida < e.comercial.margemMinima;
  return (
    <aside className="resumo">
      <h2>Resultado ao vivo</h2>
      <div className="kpis2">
        <Kpi rotulo="Potência" valor={`${num(res.kwp)} kWp`} sub={res.estimativa ? "estimada pelo consumo" : undefined} />
        <Kpi rotulo="Geração anual" valor={`${int(res.geracaoAnual)} kWh`} sub={res.geracaoAnual > 0 ? `média ${int(res.geracaoAnual / 12)} kWh/mês` : undefined} />
        <Kpi rotulo="Preço final" valor={moeda(p?.precoFinal)} destaque />
        <Kpi rotulo="Valor por kWp" valor={p?.precoPorKwp ? moeda(p.precoPorKwp) : "—"} sub={p?.precoPorKwp ? "preço final ÷ kWp" : undefined} />
        <Kpi rotulo="Payback" valor={v ? anos(v.paybackSimples) : "—"} />
        <Kpi rotulo="TIR" valor={pct(v?.tir)} />
        <Kpi rotulo="Economia no 1º ano" valor={moeda(v?.economiaAno1)} />
        {verCustos && <Kpi rotulo="Margem líquida" valor={pct(p?.dre.margemLiquida)} sub={abaixo ? "Abaixo da mínima" : undefined} />}
      </div>
      {res.geracaoAnual > 0 && (
        <div className="ger-mes">
          <b>Geração mensal (kWh){res.estimativa ? ", estimada" : ""}</b>
          <ul>
            {res.geracaoMensal.map((g, i) => (
              <li key={i}>
                <span>{MESES[i]}</span> {int(g)}
              </li>
            ))}
          </ul>
          {res.estimativa && <small className="sub">Calculada pelo consumo e pela irradiação. Os valores finais saem depois de escolher módulo e inversor.</small>}
        </div>
      )}
      {res.erros.length > 0 ? (
        <div className="pend">
          <b>{res.erros.length === 1 ? "1 pendência" : `${res.erros.length} pendências`}</b>
          <ul>
            {res.erros.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="okline">Cálculo completo, sem pendências.</p>
      )}
      {(res.avisos?.length ?? 0) > 0 && (
        <div className="avisos-conf">
          <b>Confira</b>
          <ul>
            {res.avisos!.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      <button className="sec" onClick={() => irPara("resultado")}>
        Ver resultado detalhado
      </button>
    </aside>
  );
}

function Grade12({ valores, onChange, unidade, rotulo }: { valores: number[]; onChange: (v: number[]) => void; unidade: string; rotulo: string }) {
  const [todos, setTodos] = useState(0);
  return (
    <fieldset className="grade12">
      <legend>{rotulo}</legend>
      <div className="g12">
        {MESES.map((m, i) => (
          <N
            key={m}
            rotulo={m}
            valor={valores[i]}
            min={0}
            onChange={(v) => {
              const n = [...valores];
              n[i] = v;
              onChange(n);
            }}
          />
        ))}
      </div>
      <div className="linha-acao">
        <N valor={todos} onChange={setTodos} unidade={unidade} min={0} />
        <button className="sec" type="button" onClick={() => onChange(Array(12).fill(todos))}>
          Mesmo valor nos 12 meses
        </button>
        <span className="sub">
          Média: {num(valores.reduce((a, b) => a + b, 0) / 12)} {unidade}
        </span>
      </div>
    </fieldset>
  );
}

function LocalProjeto({ p, setP }: { p: Proposta; setP: (f: (p: Proposta) => void) => void }) {
  const mun = useMunicipios();
  const cli = useEstado().clientes[p.clienteId];
  const [uf, setUf] = useState(p.local?.uf ?? cli?.uf ?? "AM");
  const [txt, setTxt] = useState(p.local?.nome ?? "");
  const opcoes = mun.lista.filter((m) => m.uf === uf);
  const doCliente = !p.local ? buscarMunicipio(cli?.cidade, cli?.uf) : undefined;
  const aplicar = (m: Municipio) => {
    setTxt(m.nome);
    setUf(m.uf);
    setP((x) => {
      x.local = { ibge: m.ibge, nome: m.nome, uf: m.uf };
      x.estado.irradiacao = irradiacaoDe(m);
    });
  };
  const naoAchou = txt.trim().length > 2 && mun.status === "ok" && !buscarMunicipio(txt, uf);
  return (
    <fieldset className="local">
      <legend>Local do projeto</legend>
      {mun.status === "erro" ? (
        <Aviso tipo="alerta">Não foi possível carregar a base de irradiação por município. Preencha o HSP manualmente.</Aviso>
      ) : (
        <>
          <div className="linha-local">
            <S rotulo="UF" valor={uf} opcoes={UFS.map((u) => [u, u] as [string, string])} onChange={(v) => { setUf(v); setTxt(""); }} />
            <label className="campo">
              <span>Município</span>
              <input
                list="lista-municipios"
                value={txt}
                placeholder={mun.status === "carregando" ? "Carregando municípios…" : "Digite e escolha o município"}
                disabled={mun.status !== "ok"}
                aria-invalid={naoAchou || undefined}
                onChange={(ev) => {
                  setTxt(ev.target.value);
                  const m = buscarMunicipio(ev.target.value, uf);
                  if (m) aplicar(m);
                }}
              />
              <datalist id="lista-municipios">
                {opcoes.map((m) => (
                  <option key={m.ibge} value={m.nome} />
                ))}
              </datalist>
            </label>
          </div>
          {naoAchou && <p className="sub">Município não encontrado em {uf}. Escolha um nome da lista.</p>}
          {doCliente && (
            <button type="button" className="sec" onClick={() => aplicar(doCliente)}>
              Usar {doCliente.nome}/{doCliente.uf} (cadastro do cliente)
            </button>
          )}
          {p.local && (
            <p className="sub">
              Irradiação de <b>{p.local.nome}/{p.local.uf}</b> preenchida automaticamente pelo Atlas Brasileiro de Energia Solar (INPE, 2017), média mensal no plano horizontal. Com módulos inclinados, a irradiação no plano dos
              módulos costuma ser um pouco maior: ajuste os meses à mão se tiver esse valor (ex.: CRESESB/SunData).
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

function AbaDados({ e, set, p, setP }: { e: EstadoProposta; set: (f: (e: EstadoProposta) => void) => void; p: Proposta; setP: (f: (p: Proposta) => void) => void }) {
  const [calc, setCalc] = useState({ te: 0, tusd: 0, icms: 0.2, pis: 0.0108, cofins: 0.0497, fioB: 0 });
  const tar = tarifaComTributos(calc.te, calc.tusd, calc.icms, calc.pis, calc.cofins);
  const og = e.onGrid;
  return (
    <div className="aba">
      <p className="intro">Preencha os campos manualmente. A leitura da conta por IA é opcional e só ajuda a preencher; revise sempre os valores.</p>
      {e.tipo !== "off_grid" && <LeituraIA set={set} />}
      <LocalProjeto p={p} setP={setP} />
      <div className="g3">
        <S<TipoTelhado | "">
          rotulo="Tipo de telhado do cliente"
          valor={e.telhado ?? ""}
          opcoes={[["", "Não informado"], ...(Object.entries(TELHADOS) as [TipoTelhado, string][])]}
          onChange={(v) => set((x) => (x.telhado = v || undefined))}
        />
      </div>
      {e.tipo !== "off_grid" && <Grade12 rotulo="Consumo mensal (kWh)" unidade="kWh" valores={e.consumoMensal} onChange={(v) => set((x) => (x.consumoMensal = v))} />}
      <Grade12
        rotulo="Irradiação: HSP (kWh/m²·dia)"
        unidade="HSP"
        valores={e.irradiacao.hsp}
        onChange={(v) =>
          set((x) => {
            x.irradiacao.hsp = v;
            x.irradiacao.ficticio = false;
          })
        }
      />
      <div className="g3">
        <T rotulo="Fonte da irradiação" valor={e.irradiacao.fonte} placeholder="Ex.: CRESESB/SunData, ponto mais próximo" onChange={(v) => set((x) => (x.irradiacao.fonte = v))} />
        <T rotulo="Referência (local/coordenadas)" valor={e.irradiacao.referencia} onChange={(v) => set((x) => (x.irradiacao.referencia = v))} />
      </div>
      {e.irradiacao.ficticio && <Aviso tipo="alerta">Os valores de HSP desta proposta são ilustrativos (fictícios). Substitua pelos dados do local.</Aviso>}

      {e.tipo !== "off_grid" && (
        <>
          <h3>Tarifa e enquadramento</h3>
          <div className="g3">
            <N rotulo="Tarifa com tributos" unidade="R$/kWh" valor={og.tarifaKwh} min={0} onChange={(v) => set((x) => (x.onGrid.tarifaKwh = v))} />
            <N rotulo="TUSD Fio B com tributos" unidade="R$/kWh" valor={og.fioBKwh} min={0} onChange={(v) => set((x) => (x.onGrid.fioBKwh = v))} />
            <N rotulo="Iluminação pública (CIP)" unidade="R$/mês" valor={og.cip} min={0} onChange={(v) => set((x) => (x.onGrid.cip = v))} />
            <S
              rotulo="Tipo de ligação"
              valor={og.tipoLigacao}
              opcoes={[
                ["monofasico", `Monofásico (${DISPONIBILIDADE_KWH.monofasico} kWh)`],
                ["bifasico", `Bifásico (${DISPONIBILIDADE_KWH.bifasico} kWh)`],
                ["trifasico", `Trifásico (${DISPONIBILIDADE_KWH.trifasico} kWh)`],
              ]}
              onChange={(v) => set((x) => (x.onGrid.tipoLigacao = v))}
            />
            <S
              rotulo="Enquadramento (Lei 14.300)"
              valor={og.enquadramento}
              opcoes={[
                ["GD2", "GD2: protocolo após 07/01/2023"],
                ["GD1", "GD1: direito adquirido"],
              ]}
              onChange={(v) => set((x) => (x.onGrid.enquadramento = v))}
            />
            <N rotulo="Ano de início da operação" valor={og.anoInicio} min={2020} max={2060} onChange={(v) => set((x) => (x.onGrid.anoInicio = Math.round(v)))} />
          </div>
          <details className="calc">
            <summary>Calculadora de tarifa a partir da conta</summary>
            <div className="g3">
              <N rotulo="TE (sem tributos)" unidade="R$/kWh" valor={calc.te} onChange={(v) => setCalc({ ...calc, te: v })} />
              <N rotulo="TUSD (sem tributos)" unidade="R$/kWh" valor={calc.tusd} onChange={(v) => setCalc({ ...calc, tusd: v })} />
              <N rotulo="TUSD Fio B (sem tributos)" unidade="R$/kWh" valor={calc.fioB} onChange={(v) => setCalc({ ...calc, fioB: v })} />
              <N rotulo="ICMS" unidade="%" escala={100} valor={calc.icms} onChange={(v) => setCalc({ ...calc, icms: v })} />
              <N rotulo="PIS" unidade="%" escala={100} valor={calc.pis} onChange={(v) => setCalc({ ...calc, pis: v })} />
              <N rotulo="COFINS" unidade="%" escala={100} valor={calc.cofins} onChange={(v) => setCalc({ ...calc, cofins: v })} />
            </div>
            <p className="formula">
              Tarifa = (TE + TUSD) ÷ (1 − ICMS − PIS − COFINS) = <b>{isFinite(tar) ? `R$ ${num(tar, 4)}/kWh` : "—"}</b>
            </p>
            <button
              className="sec"
              type="button"
              disabled={!(tar > 0)}
              onClick={() =>
                set((x) => {
                  x.onGrid.tarifaKwh = Math.round(tar * 1e4) / 1e4;
                  const d = 1 - calc.icms - calc.pis - calc.cofins;
                  if (calc.fioB > 0 && d > 0) x.onGrid.fioBKwh = Math.round((calc.fioB / d) * 1e4) / 1e4;
                })
              }
            >
              Usar na proposta
            </button>
          </details>
          <details className="calc">
            <summary>Parâmetros técnicos avançados</summary>
            <div className="g3">
              <N rotulo="Compensação desejada" unidade="%" escala={100} valor={og.percentualCompensacao} onChange={(v) => set((x) => (x.onGrid.percentualCompensacao = v))} />
              <N rotulo="Simultaneidade (autoconsumo)" unidade="%" escala={100} valor={og.simultaneidade} onChange={(v) => set((x) => (x.onGrid.simultaneidade = v))} />
              <N rotulo="Relação DC/AC alvo" valor={og.relacaoDcAcAlvo} onChange={(v) => set((x) => (x.onGrid.relacaoDcAcAlvo = v))} />
              <N rotulo="Fator de ocupação de área" valor={og.fatorOcupacaoArea} onChange={(v) => set((x) => (x.onGrid.fatorOcupacaoArea = v))} />
              <label className="campo chk">
                <input type="checkbox" checked={og.descontarDisponibilidade} onChange={(ev) => set((x) => (x.onGrid.descontarDisponibilidade = ev.target.checked))} />
                <span>Descontar custo de disponibilidade do consumo a compensar</span>
              </label>
            </div>
          </details>
        </>
      )}
      <details className="calc">
        <summary>Perdas do sistema (PR)</summary>
        <div className="g3">
          {(
            [
              ["temperatura", "Temperatura"],
              ["sujeira", "Sujeira"],
              ["cabeamento", "Cabeamento"],
              ["inversor", "Inversor"],
              ["mismatch", "Mismatch"],
              ["sombreamento", "Sombreamento"],
              ["indisponibilidade", "Indisponibilidade"],
            ] as const
          ).map(([k, r]) => (
            <N key={k} rotulo={r} unidade="%" escala={100} valor={e.onGrid.perdas[k]} min={0} max={50} onChange={(v) => set((x) => (x.onGrid.perdas[k] = v))} />
          ))}
        </div>
      </details>
    </div>
  );
}

const INSTRUCOES_IA = `Você lê uma conta de energia elétrica brasileira (imagem). Extraia SOMENTE o que estiver legível na imagem; nunca invente nem estime valores. Use null para o que não encontrar.
Responda APENAS com um objeto JSON com estas chaves:
{"titular": string|null, "concessionaria": string|null, "numeroUc": string|null, "tipoLigacao": "monofasico"|"bifasico"|"trifasico"|null, "referencia": string|null,
 "consumoMes": number|null, "historico": number[] (consumo kWh dos últimos meses do gráfico/tabela, do MAIS ANTIGO ao MAIS RECENTE, até 12 valores),
 "te": number|null (R$/kWh sem tributos), "tusd": number|null (R$/kWh sem tributos), "fioB": number|null,
 "icms": number|null (fração, ex. 0.2), "pis": number|null (fração), "cofins": number|null (fração), "cip": number|null (R$), "valorTotal": number|null (R$)}
Números com ponto decimal, sem separador de milhar.`;

interface LidoConta {
  titular?: string | null;
  concessionaria?: string | null;
  numeroUc?: string | null;
  tipoLigacao?: "monofasico" | "bifasico" | "trifasico" | null;
  referencia?: string | null;
  consumoMes?: number | null;
  historico?: number[];
  te?: number | null;
  tusd?: number | null;
  fioB?: number | null;
  icms?: number | null;
  pis?: number | null;
  cofins?: number | null;
  cip?: number | null;
  valorTotal?: number | null;
}
const nOk = (v: unknown): v is number => typeof v === "number" && isFinite(v) && v >= 0;

function LeituraIA({ set }: { set: (f: (e: EstadoProposta) => void) => void }) {
  const [usar, setUsar] = useState(false);
  const [arqs, setArqs] = useState<File[]>([]);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const [lido, setLido] = useState<LidoConta | null>(null);
  if (!temIA())
    return (
      <p className="sub">Leitura de conta por IA: disponível quando a plataforma é aberta no Claude com a sua conta.</p>
    );
  async function ler() {
    setErro("");
    setLido(null);
    setLendo(true);
    try {
      const r = (await lerContaIA(arqs, INSTRUCOES_IA)) as LidoConta;
      if (!r || typeof r !== "object") throw new Error("A IA não devolveu dados legíveis.");
      r.historico = Array.isArray(r.historico) ? r.historico.filter(nOk).slice(-12) : [];
      setLido(r);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLendo(false);
    }
  }
  const tar = lido && nOk(lido.te) && nOk(lido.tusd) ? tarifaComTributos(lido.te, lido.tusd, lido.icms ?? 0, lido.pis ?? 0, lido.cofins ?? 0) : NaN;
  const div = lido ? 1 - (lido.icms ?? 0) - (lido.pis ?? 0) - (lido.cofins ?? 0) : 1;
  return (
    <div className="ia">
      <label className="campo chk">
        <input type="checkbox" checked={usar} onChange={(ev) => setUsar(ev.target.checked)} />
        <span>Ler a conta de energia com IA (opcional)</span>
      </label>
      {usar && (
        <>
          <p className="sub">Envie foto ou print da conta (JPG, PNG ou WebP; frente e verso se o histórico estiver no verso). Os valores lidos precisam ser conferidos antes de usar.</p>
          <div className="linha-acao">
            <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(ev) => setArqs(Array.from(ev.target.files ?? []).slice(0, 4))} />
            <button type="button" disabled={!arqs.length || lendo} onClick={ler}>
              {lendo ? "Lendo a conta…" : "Ler conta"}
            </button>
          </div>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          {lido && (
            <div className="lido">
              <h4>Valores lidos (confira com a conta)</h4>
              <dl>
                <dt>Titular</dt>
                <dd>{lido.titular ?? "—"}</dd>
                <dt>Concessionária</dt>
                <dd>{lido.concessionaria ?? "—"}</dd>
                <dt>Ligação</dt>
                <dd>{lido.tipoLigacao ?? "—"}</dd>
                <dt>Histórico</dt>
                <dd>{lido.historico?.length ? `${lido.historico.map((v) => int(v)).join(" · ")} kWh (${lido.historico.length} meses)` : "—"}</dd>
                <dt>TE / TUSD</dt>
                <dd>
                  {num(lido.te, 5)} / {num(lido.tusd, 5)} R$/kWh
                </dd>
                <dt>ICMS / PIS / COFINS</dt>
                <dd>
                  {pct(lido.icms, 2)} / {pct(lido.pis, 2)} / {pct(lido.cofins, 2)}
                </dd>
                <dt>Tarifa com tributos</dt>
                <dd>{isFinite(tar) ? `R$ ${num(tar, 4)}/kWh` : "—"}</dd>
                <dt>CIP / Total</dt>
                <dd>
                  {moeda(lido.cip)} / {moeda(lido.valorTotal)}
                </dd>
              </dl>
              {(lido.historico?.length ?? 0) < 12 && <Aviso tipo="alerta">Histórico incompleto: os meses que faltam ficam com a média dos lidos. Ajuste na grade de consumo.</Aviso>}
              <button
                type="button"
                onClick={() =>
                  set((x) => {
                    const h = lido.historico ?? [];
                    if (h.length) {
                      const media = h.reduce((a, b) => a + b, 0) / h.length;
                      x.consumoMensal = Array.from({ length: 12 }, (_, i) => Math.round(h[i] ?? media));
                    }
                    if (isFinite(tar) && tar > 0) x.onGrid.tarifaKwh = Math.round(tar * 1e4) / 1e4;
                    if (nOk(lido.fioB) && div > 0) x.onGrid.fioBKwh = Math.round((lido.fioB / div) * 1e4) / 1e4;
                    if (nOk(lido.cip)) x.onGrid.cip = lido.cip;
                    if (lido.tipoLigacao && lido.tipoLigacao in DISPONIBILIDADE_KWH) x.onGrid.tipoLigacao = lido.tipoLigacao;
                  })
                }
              >
                Aplicar valores conferidos
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const PAPEIS: { chave: "modulo" | "inversor" | "bateria"; nome: string }[] = [
  { chave: "modulo", nome: "Módulo fotovoltaico" },
  { chave: "inversor", nome: "Inversor" },
  { chave: "bateria", nome: "Bateria" },
];

function AbaEquip({ e, set, verCustos, res, codigo }: { e: EstadoProposta; set: (f: (e: EstadoProposta) => void) => void; verCustos: boolean; res: ResultadoProposta; codigo?: string }) {
  const st = useEstado();
  const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  // Módulo e inversor vêm sempre do kit; só a bateria (backup e Off Grid) continua escolhida aqui.
  const bateria = PAPEIS.find((p) => p.chave === "bateria")!;
  const temEquip = !!(e.equipamentos.modulo.descricao || e.equipamentos.inversor.descricao);
  return (
    <div className="aba">
      {verCustos ? (
        <KitsFornecedores e={e} set={set} res={res} codigo={codigo} podeEscrever={st.podeEscrever} />
      ) : (
        <div className="cot-kit">
          <h3>Kit do sistema</h3>
          {temEquip ? (
            <div className="kit-atual">
              <div>
                <b>{e.kitSistema?.nome ?? "Equipamentos da proposta"}</b>
                {e.kitSistema && ` · ${e.kitSistema.fornecedor}`}
              </div>
              <small className="sub">
                {e.kitSistema
                  ? `${e.kitSistema.modulos} módulos de ${fmt(e.equipamentos.modulo.potenciaWp ?? 0)} Wp e ${e.kitSistema.inversores} inversor(es) de ${fmt(e.equipamentos.inversor.potenciaKw ?? 0)} kW.`
                  : `${e.equipamentos.modulo.descricao || "módulo não informado"} · ${e.equipamentos.inversor.descricao || "inversor não informado"}`}
              </small>
            </div>
          ) : (
            <Aviso>Nenhum kit escolhido ainda. O kit é escolhido por um administrador, que vê os preços de custo dos fornecedores.</Aviso>
          )}
        </div>
      )}
      {e.tipo !== "on_grid" && (
        <SelEquip nome={bateria.nome} tipo="bateria" valor={e.equipamentos.bateria} verCustos={verCustos} onChange={(v) => set((x) => (x.equipamentos.bateria = v as EquipSel))} />
      )}
      {e.tipo !== "on_grid" && (
        <div className="g3">
          <S
            rotulo="Tecnologia da bateria"
            valor={e.offGrid.tecnologia}
            opcoes={Object.entries(TECNOLOGIAS_BATERIA).map(([k, t]) => [k as keyof typeof TECNOLOGIAS_BATERIA, t.nome])}
            onChange={(v) => set((x) => (x.offGrid.tecnologia = v))}
          />
          <N rotulo="Tensão do banco" unidade="V" valor={e.offGrid.tensaoBancoV} min={12} max={1000} onChange={(v) => set((x) => (x.offGrid.tensaoBancoV = v))} />
          {e.tipo === "hibrido" ? (
            <N rotulo="Autonomia do backup" unidade="horas" valor={e.hibrido?.horasBackup ?? 0} min={0.5} max={72} onChange={(v) => set((x) => (x.hibrido = { horasBackup: v }))} />
          ) : (
            <N rotulo="Dias de autonomia" valor={e.offGrid.diasAutonomia} min={0.5} max={10} onChange={(v) => set((x) => (x.offGrid.diasAutonomia = v))} />
          )}
          <N rotulo="Surto do inversor" unidade="× nominal" valor={e.offGrid.inversorSurto} min={1} max={5} onChange={(v) => set((x) => (x.offGrid.inversorSurto = v))} />
          <N rotulo="Margem do inversor" unidade="×" valor={e.offGrid.margemInversor} min={1} max={3} onChange={(v) => set((x) => (x.offGrid.margemInversor = v))} />
        </div>
      )}
    </div>
  );
}

type EquipSelX = EquipSel & { catalogoId?: string; refId?: string };

function SelEquip({ nome, tipo, valor, onChange, verCustos }: { nome: string; tipo: TipoEquip; valor: EquipSelX | undefined; onChange: (v: EquipSelX) => void; verCustos: boolean }) {
  const st = useEstado();
  const lista = Object.values(st.equipamentos)
    .filter((q) => q.tipo === tipo)
    .sort((a, b) => `${a.fabricante} ${a.modelo}`.localeCompare(`${b.fabricante} ${b.modelo}`));
  const modo = valor?.refId ?? (valor?.manual ? "manual" : (valor?.catalogoId ?? ""));
  const refs = gruposRef(tipo);
  const v: EquipSelX = valor ?? { descricao: "", custo: 0 };
  const upd = (p: Partial<EquipSelX>) => onChange({ ...v, ...p });
  return (
    <fieldset className="equip">
      <legend>{nome}</legend>
      <label className="campo">
        <span>Origem</span>
        <select
          value={modo}
          onChange={(ev) => {
            const k = ev.target.value;
            const r = refPorId(k);
            if (k === "manual") onChange({ ...v, manual: true, catalogoId: undefined, refId: undefined });
            else if (!k) onChange({ descricao: "", custo: 0 });
            else if (r)
              onChange({
                manual: true,
                refId: r.id,
                descricao: r.descricao,
                custo: v.refId || v.manual ? v.custo : 0,
                potenciaWp: r.potenciaWp,
                areaM2: r.areaM2,
                potenciaKw: r.potenciaKw,
                capacidadeKwh: r.capacidadeKwh,
                tensaoV: r.tensaoV,
                garantiaAnos: v.refId || v.manual ? v.garantiaAnos : undefined,
              });
            else {
              const q = st.equipamentos[k];
              onChange({
                catalogoId: q.id,
                descricao: `${q.fabricante} ${q.modelo}`,
                custo: q.custo,
                potenciaWp: q.potenciaWp,
                areaM2: q.areaM2,
                potenciaKw: q.potenciaKw,
                capacidadeKwh: q.capacidadeKwh,
                tensaoV: q.tensaoV,
                garantiaAnos: q.garantiaAnos,
              });
            }
          }}
        >
          <option value="">Selecione…</option>
          <option value="manual">Digitar dados manualmente</option>
          {lista.length > 0 && (
            <optgroup label="Seu banco de equipamentos">
              {lista.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.fabricante} {q.modelo}
                  {q.potenciaWp ? ` · ${q.potenciaWp} Wp` : q.potenciaKw ? ` · ${String(q.potenciaKw).replace(".", ",")} kW` : q.capacidadeKwh ? ` · ${String(q.capacidadeKwh).replace(".", ",")} kWh` : ""}
                  {q.ficticio ? " (fictício)" : ""}
                </option>
              ))}
            </optgroup>
          )}
          {v.catalogoId && !st.equipamentos[v.catalogoId] && <option value={v.catalogoId}>{v.descricao} (removido do banco)</option>}
          {refs.map(([g, itens]) => (
            <optgroup key={g} label={`Referência: ${g}`}>
              {itens.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.descricao}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {(v.manual || v.catalogoId) && (
        <div className="g3">
          <T rotulo="Descrição (fabricante e modelo)" valor={v.descricao} onChange={(d) => upd({ descricao: d })} disabled={!v.manual} />
          {tipo === "modulo" && (
            <>
              <N rotulo="Potência" unidade="Wp" valor={v.potenciaWp} min={0} disabled={!v.manual} onChange={(x) => upd({ potenciaWp: x })} />
              <N rotulo="Área" unidade="m²" valor={v.areaM2} min={0} disabled={!v.manual} onChange={(x) => upd({ areaM2: x })} />
            </>
          )}
          {(tipo === "inversor" || tipo === "inversor_offgrid") && <N rotulo="Potência nominal" unidade="kW" valor={v.potenciaKw} min={0} disabled={!v.manual} onChange={(x) => upd({ potenciaKw: x })} />}
          {tipo === "bateria" && (
            <>
              <N rotulo="Capacidade" unidade="kWh" valor={v.capacidadeKwh} min={0} disabled={!v.manual} onChange={(x) => upd({ capacidadeKwh: x })} />
              <N rotulo="Tensão" unidade="V" valor={v.tensaoV} min={0} disabled={!v.manual} onChange={(x) => upd({ tensaoV: x })} />
            </>
          )}
          <N rotulo="Garantia" unidade="anos" valor={v.garantiaAnos} min={0} disabled={!v.manual} onChange={(x) => upd({ garantiaAnos: x })} />
          {verCustos && <N rotulo="Custo unitário" unidade="R$" valor={v.custo} min={0} onChange={(x) => upd({ custo: x })} dica={v.catalogoId ? "Pode ajustar só nesta proposta" : undefined} />}
        </div>
      )}
      {v.refId && <p className="sub">Item de referência, sem marca e sem preço: complete a descrição com fabricante e modelo e informe o custo unitário. Para reaproveitar, cadastre-o no banco de equipamentos.</p>}
    </fieldset>
  );
}

const CARGA_NOVA: Carga = { nome: "", quantidade: 1, potenciaW: 0, horasDia: 0, simultaneidade: 1, fatorPartida: 1, essencial: true, fracaoNoturna: 0.5 };

function AbaCargas({ e, set }: { e: EstadoProposta; set: (f: (e: EstadoProposta) => void) => void }) {
  const cargas = e.offGrid.cargas;
  const upd = (i: number, p: Partial<Carga>) => set((x) => (x.offGrid.cargas[i] = { ...x.offGrid.cargas[i], ...p }));
  const total = cargas.reduce((a, c) => a + c.quantidade * c.potenciaW * c.horasDia, 0) / 1000;
  return (
    <div className="aba">
      {e.tipo === "hibrido" ? (
        <p className="intro">
          No Híbrido, os módulos são dimensionados pelo consumo da conta e as baterias pelas cargas que devem continuar ligadas na falta de energia. Marque como <b>essencial</b> o que fica no backup
          (sem nenhuma marcada, entram todas). A autonomia em horas fica na aba Equipamentos.
        </p>
      ) : (
        <p className="intro">O Off Grid é dimensionado pelo perfil de cargas. Consumo diário estimado: <b>{num(total)} kWh/dia</b>.</p>
      )}
      <div className="scroll">
        <table className="tab cargas">
          <thead>
            <tr>
              <th>Carga</th>
              <th>Qtd.</th>
              <th>Potência (W)</th>
              <th>Horas/dia</th>
              <th>Simult. (%)</th>
              <th>Partida (×)</th>
              <th>Noite (%)</th>
              <th>Essencial</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {cargas.map((c, i) => (
              <tr key={i}>
                <td>
                  <input value={c.nome} aria-label="Nome da carga" onChange={(ev) => upd(i, { nome: ev.target.value })} />
                </td>
                <td>
                  <N valor={c.quantidade} min={0} onChange={(v) => upd(i, { quantidade: v })} />
                </td>
                <td>
                  <N valor={c.potenciaW} min={0} onChange={(v) => upd(i, { potenciaW: v })} />
                </td>
                <td>
                  <N valor={c.horasDia} min={0} max={24} onChange={(v) => upd(i, { horasDia: v })} />
                </td>
                <td>
                  <N valor={c.simultaneidade} escala={100} min={0} max={100} onChange={(v) => upd(i, { simultaneidade: v })} />
                </td>
                <td>
                  <N valor={c.fatorPartida} min={1} max={10} onChange={(v) => upd(i, { fatorPartida: v })} />
                </td>
                <td>
                  <N valor={c.fracaoNoturna} escala={100} min={0} max={100} onChange={(v) => upd(i, { fracaoNoturna: v })} />
                </td>
                <td>
                  <input type="checkbox" aria-label="Essencial" checked={c.essencial} onChange={(ev) => upd(i, { essencial: ev.target.checked })} />
                </td>
                <td>
                  <button className="link" onClick={() => set((x) => x.offGrid.cargas.splice(i, 1))}>
                    Remover
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="sec" onClick={() => set((x) => x.offGrid.cargas.push({ ...CARGA_NOVA }))}>
        Adicionar carga
      </button>
      <h3>Viabilidade</h3>
      <div className="g3">
        <N
          rotulo="Custo da alternativa evitada"
          unidade="R$/kWh"
          dica="Ex.: custo do kWh com gerador a diesel. Sem ele, a viabilidade não é calculada."
          valor={e.offGrid.custoEvitadoKwh}
          min={0}
          onChange={(v) => set((x) => (x.offGrid.custoEvitadoKwh = v))}
        />
      </div>
    </div>
  );
}

function AbaCustos({ e, set, res, codigo }: { e: EstadoProposta; set: (f: (e: EstadoProposta) => void) => void; res: ResultadoProposta; codigo?: string }) {
  const st = useEstado();
  const c = e.comercial;
  const grupos = ["Materiais", "Serviços", "Indiretos"] as const;
  return (
    <div className="aba">
      <h3>Custos do projeto</h3>
      <p className="sub">
        Valores desta proposta, copiados de Configurações quando ela foi criada{st.custos?.origem === "demonstracao" ? " (valores de exemplo, fictícios)" : ""}. Cada um pode ser o valor total ou por kWp.
      </p>
      {e.custosKit ? (
        <>
          <CotacaoKitFornecedores e={e} set={set} res={res} codigo={codigo} />
          <CamposKit kit={e.custosKit} kwp={res.kwp} onChange={(k) => set((x) => (x.custosKit = k))} />
          {!(e.custosKit.valorKit.valor > 0) && <p className="sub">Sem kit selecionado, a proposta fica com pendência: o custo vem do kit de menor preço escolhido na aba Equipamentos.</p>}
          <h4>Indiretos</h4>
          <CamposIndiretos p={e.parametrosCustos} onChange={(p) => set((x) => (x.parametrosCustos = p))} />
          <button className="sec" disabled={!st.custos} onClick={() => set((x) => { x.parametrosCustos = { ...parametrosCustosVazios(), ...st.custos!.valores }; x.custosKit = st.custos!.kit ? structuredClone(st.custos!.kit) : custosKitVazios(); })}>
            Recarregar das Configurações
          </button>
        </>
      ) : (
        <>
          <Aviso>
            Esta proposta usa o modelo antigo de custos (materiais e serviços detalhados).{" "}
            <button className="link" onClick={() => set((x) => (x.custosKit = st.custos?.kit ? structuredClone(st.custos.kit) : custosKitVazios()))}>
              Usar o modelo por kit
            </button>
          </Aviso>
          {grupos.map((g) => (
            <fieldset key={g}>
              <legend>{g}</legend>
              <div className="g3">
                {CAMPOS_CUSTOS_INSTALACAO.filter((k) => k.grupo === g).map((k) => (
                  <N key={k.chave} rotulo={k.rotulo} unidade={k.percentual ? "%" : k.unidade} escala={k.percentual ? 100 : 1} min={0} valor={e.parametrosCustos[k.chave]} onChange={(v) => set((x) => (x.parametrosCustos[k.chave] = v))} />
                ))}
              </div>
            </fieldset>
          ))}
        </>
      )}
      <h3>Itens adicionais</h3>
      <div className="scroll">
        <table className="tab">
          <thead>
            <tr>
              <th>Categoria</th>
              <th>Descrição</th>
              <th>Qtd.</th>
              <th>Unid.</th>
              <th>Custo unit. (R$)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {e.itensAdicionais.map((it, i) => (
              <tr key={i}>
                <td>
                  <select value={it.categoria} aria-label="Categoria" onChange={(ev) => set((x) => (x.itensAdicionais[i].categoria = ev.target.value as CategoriaCusto))}>
                    {Object.entries(CATEGORIAS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.nome}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input value={it.descricao} aria-label="Descrição" onChange={(ev) => set((x) => (x.itensAdicionais[i].descricao = ev.target.value))} />
                </td>
                <td>
                  <N valor={it.quantidade} min={0} onChange={(v) => set((x) => (x.itensAdicionais[i].quantidade = v))} />
                </td>
                <td>
                  <input value={it.unidade} aria-label="Unidade" onChange={(ev) => set((x) => (x.itensAdicionais[i].unidade = ev.target.value))} />
                </td>
                <td>
                  <N valor={it.custoUnitario} min={0} onChange={(v) => set((x) => (x.itensAdicionais[i].custoUnitario = v))} />
                </td>
                <td>
                  <button className="link" onClick={() => set((x) => x.itensAdicionais.splice(i, 1))}>
                    Remover
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="sec" onClick={() => set((x) => x.itensAdicionais.push({ categoria: "execucao", descricao: "", quantidade: 1, unidade: "vb", custoUnitario: 0 }))}>
        Adicionar item
      </button>

      <h3>Política comercial desta proposta</h3>
      <div className="g3">
        <N rotulo="Margem líquida desejada" unidade="%" escala={100} valor={c.margemDesejada} onChange={(v) => set((x) => (x.comercial.margemDesejada = v))} />
        <N rotulo="Margem mínima" unidade="%" escala={100} valor={c.margemMinima} onChange={(v) => set((x) => (x.comercial.margemMinima = v))} />
        <N rotulo="Contingência" unidade="% do direto" escala={100} valor={c.contingencia} onChange={(v) => set((x) => (x.comercial.contingencia = v))} />
        <N rotulo="Parcela de serviços no preço" unidade="%" escala={100} valor={c.parcelaServicos} onChange={(v) => set((x) => (x.comercial.parcelaServicos = v))} />
        <N rotulo="Comissões fixas" unidade="R$" valor={c.comissoesFixas} min={0} onChange={(v) => set((x) => (x.comercial.comissoesFixas = v))} />
        <N
          rotulo="Preço negociado"
          unidade="R$"
          dica={res.precificacao ? `Recomendado: ${moeda(res.precificacao.precoRecomendado)} · mínimo: ${moeda(res.precificacao.precoMinimo)}. Deixe vazio para usar o recomendado.` : undefined}
          valor={c.precoNegociado ?? null}
          min={0}
          disabled={!st.perm.editarPreco}
          onChange={(v) => set((x) => (x.comercial.precoNegociado = v > 0 ? v : null))}
        />
      </div>
      <details className="calc">
        <summary>Tributos e percentuais sobre a venda</summary>
        <div className="scroll">
          <table className="tab">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Alíquota (%)</th>
                <th>Base</th>
              </tr>
            </thead>
            <tbody>
              {c.percentuais.map((p, i) => (
                <tr key={i}>
                  <td>{p.nome}</td>
                  <td>
                    <N valor={p.aliquota} escala={100} min={0} max={100} onChange={(v) => set((x) => (x.comercial.percentuais[i].aliquota = v))} />
                  </td>
                  <td>{({ receita: "Receita", servicos: "Serviços", materiais: "Materiais", lucro: "Lucro" } as const)[p.base]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          className="sec"
          onClick={() =>
            set((x) => {
              const cfg = comercialAtual();
              x.comercial = { ...x.comercial, percentuais: cfg.percentuais, parcelaServicos: cfg.parcelaServicos, margemDesejada: cfg.margemDesejada, margemMinima: cfg.margemMinima, contingencia: cfg.contingencia };
              x.premissas = { ...premissasAtuais() };
            })
          }
        >
          Recarregar política e premissas das Configurações
        </button>
      </details>
      <ResumoCustoPreco res={res} />
    </div>
  );
}

/** Do custo ao preço: mostra cada passo usado no preço final, no valor por kWp, na TIR e no payback. */
function ResumoCustoPreco({ res }: { res: ResultadoProposta }) {
  const p = res.precificacao;
  const v = res.viabilidade;
  if (!p)
    return (
      <div className="cartao resumo-preco">
        <h3>Do custo ao preço</h3>
        <Aviso tipo="alerta">Preço ainda não calculado: {res.erros[0] ?? "complete os dados da proposta."}</Aviso>
      </div>
    );
  const linhas: [string, string, string?][] = [
    ["Custo direto", moeda(p.custoDireto), p.contingencia > 0 ? `inclui contingência de ${moeda(p.contingencia)}` : undefined],
    ["Custo indireto", moeda(p.custoIndireto)],
    ["Custo total", moeda(p.custoTotal), p.custoPorKwp ? `${moeda(p.custoPorKwp)}/kWp` : undefined],
    ["Tributos e comissões sobre o preço", pct(p.aliquotaEfetivaReceita), p.aliquotaLucro > 0 ? `+ ${pct(p.aliquotaLucro)} sobre o lucro` : undefined],
    ["Preço mínimo (margem mínima)", moeda(p.precoMinimo)],
    ["Preço recomendado (margem desejada)", moeda(p.precoRecomendado)],
    ["Preço final", moeda(p.precoFinal), p.descontoSobreRecomendado > 0.00001 ? `desconto de ${pct(p.descontoSobreRecomendado)} sobre o recomendado` : undefined],
    ["Valor por kWp", p.precoPorKwp ? moeda(p.precoPorKwp) : "—", "preço final ÷ potência"],
    ["Margem líquida", pct(p.dre.margemLiquida), `lucro líquido ${moeda(p.dre.lucroLiquido)}`],
    ["Investimento do cliente (TIR e payback)", moeda(p.precoFinal), "o preço final é o desembolso no ano 0"],
    ["TIR", pct(v?.tir), v ? `VPL ${moeda(v.vpl)}` : "informe tarifa e consumo"],
    ["Payback", v ? anos(v.paybackSimples) : "—", v ? `descontado: ${anos(v.paybackDescontado)}` : undefined],
  ];
  return (
    <div className="cartao resumo-preco">
      <h3>Do custo ao preço</h3>
      <p className="sub">Preço = custo total ÷ (1 − tributos e comissões − margem). TIR e payback usam o preço final como investimento e a economia na conta de energia como retorno.</p>
      <table className="tab">
        <tbody>
          {linhas.map(([r, val, obs]) => (
            <tr key={r}>
              <th scope="row">{r}</th>
              <td className="num-d">{val}</td>
              <td className="sub">{obs ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.alertas.map((a) => (
        <Aviso key={a} tipo="alerta">
          {a}
        </Aviso>
      ))}
    </div>
  );
}

function Tabela({ cab, linhas, classe = "" }: { cab: string[]; linhas: ReactNode[][]; classe?: string }) {
  return (
    <div className="scroll">
      <table className={`tab ${classe}`}>
        <thead>
          <tr>
            {cab.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>
              {l.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AbaResultado({ e, res, verCustos }: { e: EstadoProposta; res: ResultadoProposta; verCustos: boolean }) {
  const og = res.onGrid;
  const off = res.offGrid;
  const p = res.precificacao;
  const v = res.viabilidade;
  const comissoes = verCustos ? comissaoPrevista(e, res) : [];
  const memoria = [...(og?.memoria ?? []), ...(off?.memoria ?? []), ...(res.hibrido?.memoria ?? []), ...(verCustos ? (p?.memoria ?? []) : []), ...(v?.memoria ?? [])];
  return (
    <div className="aba">
      {res.erros.length > 0 && (
        <Aviso tipo="alerta">
          <b>Pendências:</b>
          <ul>
            {res.erros.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {og && (
        <>
          <h3>{e.tipo === "hibrido" ? "Dimensionamento do gerador (conectado à rede)" : "Dimensionamento On Grid"}</h3>
          <div className="kpis">
            <Kpi rotulo="Potência instalada" valor={`${num(og.kwpInstalado)} kWp`} sub={`necessária ${num(og.kwpNecessario)} kWp`} />
            <Kpi rotulo="Módulos" valor={int(og.numeroModulos)} />
            <Kpi rotulo="Inversores" valor={`${og.numeroInversores} × ${num(og.potenciaAcKw / og.numeroInversores, 1)} kW`} sub={`DC/AC ${num(og.relacaoDcAc)}`} />
            <Kpi rotulo="Geração anual" valor={`${int(og.geracaoAnual)} kWh`} sub={`${int(og.produtividade)} kWh/kWp·ano`} />
            <Kpi rotulo="Área necessária" valor={og.areaNecessaria > 0 ? `${num(og.areaNecessaria, 1)} m²` : "—"} sub={og.areaNecessaria > 0 ? undefined : "área do módulo não informada"} />
            <Kpi rotulo="PR" valor={pct(og.pr)} />
            <Kpi rotulo="Economia mensal média" valor={moeda(og.economiaMensalMedia)} />
            <Kpi rotulo="Conta residual média" valor={moeda(og.contaResidualMedia)} />
          </div>
          <BarrasMensais a={e.consumoMensal} b={og.geracaoMensal} rotA="Consumo" rotB="Geração" />
          {og.alertas.length > 0 && (
            <Aviso tipo="alerta">
              <ul>
                {og.alertas.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
        </>
      )}
      {off && (
        <>
          <h3>Dimensionamento Off Grid</h3>
          <div className="kpis">
            <Kpi rotulo="Consumo diário" valor={`${num(off.consumoDiarioKwh)} kWh`} sub={`noturno ${num(off.consumoNoturnoKwh)} kWh`} />
            <Kpi rotulo="Potência simultânea" valor={`${int(off.potenciaSimultaneaW)} W`} sub={`pico de partida ${int(off.potenciaPicoW)} W`} />
            <Kpi rotulo="Banco de baterias" valor={`${off.baterias.total} un.`} sub={`${off.baterias.emSerie} em série × ${off.baterias.strings} · ${num(off.baterias.capacidadeTotalKwh, 1)} kWh`} />
            <Kpi rotulo="Gerador FV" valor={`${num(off.kwpInstalado)} kWp`} sub={`${off.numeroModulos} módulos`} />
            <Kpi rotulo="Inversores" valor={`${off.inversores} × ${num(off.potenciaInversorKw, 1)} kW`} />
            <Kpi rotulo="Controlador" valor={`${num(off.correnteControladorA, 0)} A`} />
            <Kpi rotulo="Recarga do banco" valor={off.tempoRecargaH != null ? `${num(off.tempoRecargaH, 1)} h de sol` : "—"} />
            <Kpi rotulo="Gerador de apoio" valor={off.necessitaGerador ? "Recomendado" : "Não necessário"} />
          </div>
          <BarrasMensais a={res.geracaoMensal} rotA="Geração estimada" />
          {off.alertas.length > 0 && (
            <Aviso tipo="alerta">
              <ul>
                {off.alertas.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
        </>
      )}
      {res.hibrido && (
        <>
          <h3>Backup com baterias (Híbrido)</h3>
          <div className="kpis">
            <Kpi rotulo="Cargas de backup" valor={`${int(res.hibrido.potenciaBackupW)} W`} sub={`${res.hibrido.cargasConsideradas} carga(s) · partida ${int(res.hibrido.potenciaPicoW)} W`} />
            <Kpi rotulo="Energia de backup" valor={`${num(res.hibrido.energiaBackupKwh)} kWh`} sub={`${num(e.hibrido?.horasBackup ?? 0, 1)} h desejadas`} />
            <Kpi rotulo="Banco de baterias" valor={`${res.hibrido.baterias.total} un.`} sub={`${res.hibrido.baterias.emSerie} em série × ${res.hibrido.baterias.strings} · ${num(res.hibrido.baterias.capacidadeTotalKwh, 1)} kWh`} />
            <Kpi rotulo="Autonomia real" valor={`${num(res.hibrido.autonomiaRealH, 1)} h`} sub={`capacidade útil ${num(res.hibrido.capacidadeUtilKwh, 1)} kWh`} />
            <Kpi rotulo="Recarga do banco" valor={res.hibrido.tempoRecargaH != null ? `${num(res.hibrido.tempoRecargaH, 1)} h de sol` : "—"} />
          </div>
          {res.hibrido.alertas.length > 0 && (
            <Aviso tipo="alerta">
              <ul>
                {res.hibrido.alertas.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
        </>
      )}
      {(() => {
        const esc = e.cotacoesKit?.find((c) => c.escolhida);
        const doKit = (esc?.itens ?? []).filter((i) => i.descricao.trim());
        if (!doKit.length) return null;
        return (
          <>
            <h3>{`Itens do kit (${esc!.fornecedor})`}</h3>
            <p className="sub">Composição do kit escolhido em Custos e preço. É esta lista que sai na proposta em PDF.</p>
            <Tabela cab={["Qtd.", "Unid.", "Item"]} linhas={doKit.map((i) => [int(i.quantidade), i.unidade || "un", i.descricao])} />
          </>
        );
      })()}
      {res.itens.length > 0 && (
        <>
          <h3>Lista de materiais e serviços</h3>
          <Tabela
            cab={verCustos ? ["Categoria", "Descrição", "Qtd.", "Unid.", "Custo unit.", "Total"] : ["Categoria", "Descrição", "Qtd.", "Unid."]}
            linhas={res.itens
              .filter((i) => i.quantidade * (i.custoUnitario || 1) !== 0)
              .map((i) => [CATEGORIAS[i.categoria].nome, i.descricao || "—", num(i.quantidade, i.quantidade % 1 ? 2 : 0), i.unidade, ...(verCustos ? [moeda(i.custoUnitario), moeda(i.quantidade * i.custoUnitario)] : [])])}
          />
        </>
      )}
      {p && (
        <>
          <h3>Preço</h3>
          <div className="kpis">
            <Kpi rotulo="Preço final" valor={moeda(p.precoFinal)} sub={p.precoPorKwp ? `${moeda(p.precoPorKwp)}/kWp` : undefined} destaque />
            {verCustos && <Kpi rotulo="Preço recomendado" valor={moeda(p.precoRecomendado)} />}
            {verCustos && <Kpi rotulo="Preço mínimo" valor={moeda(p.precoMinimo)} />}
            {verCustos && <Kpi rotulo="Custo total" valor={moeda(p.custoTotal)} sub={p.custoPorKwp ? `${moeda(p.custoPorKwp)}/kWp` : undefined} />}
            {verCustos && <Kpi rotulo="Margem líquida" valor={pct(p.dre.margemLiquida)} />}
            {verCustos && <Kpi rotulo="Markup" valor={num(p.dre.markup, 3)} />}
          </div>
          {verCustos && p.alertas.length > 0 && (
            <Aviso tipo="alerta">
              <ul>
                {p.alertas.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
          {verCustos && (
            <div className="duas-tab">
              <div>
                <h4>Custos por categoria</h4>
                <Tabela cab={["Categoria", "Valor"]} linhas={[...p.custoPorCategoria.filter((c) => c.valor).map((c) => [c.nome, moeda(c.valor)]), ["Contingência", moeda(p.contingencia)], [<b key="t">Custo total</b>, <b key="v">{moeda(p.custoTotal)}</b>]]} />
              </div>
              <div>
                <h4>DRE do projeto</h4>
                <Tabela
                  cab={["Linha", "Valor"]}
                  linhas={[
                    ["Receita bruta", moeda(p.dre.receitaBruta)],
                    ["(−) Deduções", moeda(-p.dre.deducoes)],
                    ["Receita líquida", moeda(p.dre.receitaLiquida)],
                    ["(−) Custo direto", moeda(-p.dre.custoDireto)],
                    ["(−) Comissões", moeda(-p.dre.comissoes)],
                    ["Margem de contribuição", `${moeda(p.dre.margemContribuicao)} · ${pct(p.dre.margemContribuicaoPct)}`],
                    ["(−) Custo indireto", moeda(-p.dre.custoIndireto)],
                    ["(−) IRPJ/CSLL sobre lucro", moeda(-p.dre.tributosLucro)],
                    [<b key="l">Lucro líquido</b>, <b key="v">{`${moeda(p.dre.lucroLiquido)} · ${pct(p.dre.margemLiquida)}`}</b>],
                  ]}
                />
              </div>
            </div>
          )}
          {comissoes.length > 0 && (
            <>
              <h4>Comissão prevista</h4>
              <Tabela cab={["Regra", "Base", "Percentual", "Valor"]} linhas={comissoes.map((c) => [c.regra.nome, moeda(c.base), pct(c.percentualAplicado), moeda(c.valor)])} />
            </>
          )}
        </>
      )}
      {v && (
        <>
          <h3>Viabilidade para o cliente ({e.premissas.horizonteAnos} anos)</h3>
          <div className="kpis">
            <Kpi rotulo="Payback simples" valor={anos(v.paybackSimples)} destaque />
            <Kpi rotulo="Payback descontado" valor={anos(v.paybackDescontado)} />
            <Kpi rotulo="TIR" valor={pct(v.tir)} />
            <Kpi rotulo="TIRM" valor={pct(v.tirm)} />
            <Kpi rotulo="VPL" valor={moeda(v.vpl)} sub={`TMA ${pct(e.premissas.tma)}`} />
            <Kpi rotulo="ROI" valor={pct(v.roi)} />
            <Kpi rotulo="Índice de lucratividade" valor={num(v.indiceLucratividade)} />
            <Kpi rotulo="LCOE" valor={`R$ ${num(v.lcoe, 3)}/kWh`} />
            <Kpi rotulo="Economia acumulada" valor={moeda(v.economiaAcumulada)} />
            <Kpi rotulo="CO₂ evitado" valor={`${num(v.co2EvitadoT, 1)} t`} />
          </div>
          <h4>Fluxo de caixa acumulado</h4>
          <FluxoAcumulado valores={[-(p?.precoFinal ?? 0), ...v.fluxos.map((f) => f.acumulado)]} />
          {v.mensagens.length > 0 && (
            <Aviso>
              <ul>
                {v.mensagens.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
          <details className="calc">
            <summary>Tabela ano a ano</summary>
            <Tabela
              classe="num-tab"
              cab={["Ano", "Geração (kWh)", "Fio B", "Economia", "O&M", "Substituições", "Fluxo", "Acumulado"]}
              linhas={v.fluxos.map((f) => [`${f.ano} (${f.anoCalendario})`, int(f.geracao), pct(f.pctFioB, 0), moeda(f.economia), moeda(-f.opex), moeda(-f.substituicoes), moeda(f.fluxo), moeda(f.acumulado)])}
            />
          </details>
        </>
      )}
      {memoria.length > 0 && (
        <details className="calc">
          <summary>Memória de cálculo ({memoria.length} passos)</summary>
          <Tabela cab={["Etapa", "Fórmula", "Valor"]} linhas={memoria.map((m) => [m.label, <code key="f">{m.formula}</code>, `${typeof m.value === "number" ? num(m.value, 4) : (m.value ?? "—")} ${m.unit ?? ""}`])} />
        </details>
      )}
    </div>
  );
}

function AbaVenda({
  p,
  setP,
  res,
  verCustos,
  toast,
  alterado,
}: {
  p: Proposta;
  setP: (f: (p: Proposta) => void) => void;
  res: ResultadoProposta;
  verCustos: boolean;
  toast: ReturnType<typeof useToast>;
  alterado: boolean;
}) {
  const st = useEstado();
  const [gerando, setGerando] = useState("");
  const aprovadaAntes = st.propostas[p.id]?.statusComercial === "aprovada";
  const acesso = useAcesso();
  const ehAdmin = st.papel === "admin";
  const opcoes = Object.entries(STATUS)
    .filter(([k]) => !aprovadaAntes || k === "aprovada" || k === "perdida")
    .filter(([k]) => k !== "aprovada" || aprovadaAntes || p.statusComercial === "aprovada" || st.perm.aprovarVenda)
    .map(([k, v]) => [k, v.nome] as [string, string]);
  const abaixo = res.precificacao && res.precificacao.dre.margemLiquida < p.estado.comercial.margemMinima;
  async function pdf(tipo: "comercial" | "gerencial") {
    setGerando(tipo);
    try {
      const blob = await gerarPdf(tipo, p, res, st);
      await baixar(`${p.codigo}-${tipo}.pdf`, blob);
    } catch (e) {
      toast.erro(e);
    } finally {
      setGerando("");
    }
  }
  return (
    <div className="aba">
      <div className="g3">
        <T rotulo="Título da proposta" valor={p.titulo} onChange={(v) => setP((x) => (x.titulo = v))} />
        <S rotulo="Status comercial" valor={p.statusComercial} opcoes={opcoes} onChange={(v) => setP((x) => (x.statusComercial = v))} />
        <N rotulo="Validade" unidade="dias" valor={p.validadeDias} min={1} max={180} onChange={(v) => setP((x) => (x.validadeDias = Math.round(v)))} />
      </div>
      <div className="g3">
        {ehAdmin ? (
          <S
            rotulo="Vendedor responsável"
            valor={p.responsavel ?? ""}
            opcoes={[
              ["", "Sem responsável"],
              ...Object.values(acesso.usuarios)
                .filter((u) => u.ativo || u.login === p.responsavel)
                .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
                .map((u) => [u.login, `${u.nome} (${nomePapel(u.papel)})`] as [string, string]),
            ]}
            onChange={(v) => setP((x) => (x.responsavel = v || undefined))}
          />
        ) : (
          <div className="campo">
            <span>Vendedor responsável</span>
            <b>{(p.responsavel && acesso.usuarios[p.responsavel]?.nome) || p.responsavel || "—"}</b>
          </div>
        )}
        {!verCustos && st.perm.editarPreco && (
          <N
            rotulo="Preço negociado"
            unidade="R$"
            dica={res.precificacao ? `Recomendado: ${moeda(res.precificacao.precoRecomendado)}. Deixe vazio para usar o recomendado.` : undefined}
            valor={p.estado.comercial.precoNegociado ?? null}
            min={0}
            onChange={(v) => setP((x) => (x.estado.comercial.precoNegociado = v > 0 ? v : null))}
          />
        )}
        {!verCustos && !st.perm.editarPreco && p.estado.comercial.precoNegociado ? (
          <div className="campo">
            <span>Preço negociado</span>
            <b>{moeda(p.estado.comercial.precoNegociado)}</b>
          </div>
        ) : null}
      </div>
      {!verCustos && abaixo && <Aviso tipo="alerta">O preço ficou abaixo do mínimo permitido pela política comercial. A venda só pode ser aprovada por quem tem acesso a custos.</Aviso>}
      {!st.perm.aprovarVenda && !aprovadaAntes && <p className="sub">Seu usuário não aprova vendas: o status “Aprovada” fica com o administrador.</p>}
      {aprovadaAntes && <p className="sub">Venda aprovada: o status só pode mudar para “Perdida”.</p>}
      {abaixo && p.statusComercial === "aprovada" && !aprovadaAntes && <Aviso tipo="alerta">A margem líquida está abaixo da mínima. Confirme a aprovação da diretoria antes de salvar.</Aviso>}
      <T rotulo="Condições de pagamento" longo valor={p.condicoes} onChange={(v) => setP((x) => (x.condicoes = v))} placeholder="Ex.: 30 % na assinatura, 60 % na entrega dos equipamentos, 10 % após a homologação." />
      <T rotulo="Observações para o cliente" longo valor={p.observacoes} onChange={(v) => setP((x) => (x.observacoes = v))} />
      <h3>Documentos</h3>
      {res.erros.length > 0 && <Aviso tipo="alerta">Resolva as pendências para gerar os documentos.</Aviso>}
      {alterado && <p className="sub">Os documentos usam os dados da tela, inclusive alterações ainda não salvas.</p>}
      {temDownloads() ? (
        <div className="linha-acao">
          <button disabled={!!gerando || res.erros.length > 0} onClick={() => pdf("comercial")}>
            {gerando === "comercial" ? "Gerando…" : "Proposta comercial (PDF)"}
          </button>
          {verCustos && st.perm.pdfGerencial && (
            <button className="sec" disabled={!!gerando || res.erros.length > 0} onClick={() => pdf("gerencial")}>
              {gerando === "gerencial" ? "Gerando…" : "Relatório gerencial (PDF)"}
            </button>
          )}
        </div>
      ) : (
        <p className="sub">Download de PDF disponível quando a plataforma é aberta no Claude.</p>
      )}
    </div>
  );
}
