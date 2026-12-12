/**
 * Catálogo de fornecedor (Aldo Solar), seleção, comparação e orçamento de equipamentos.
 * Fonte dos dados: importação de planilha, tabela colada ou print do portal (lido por IA e conferido).
 * A consulta direta ao site depende de API oficial e credenciais no servidor: aqui ela aparece como indisponível.
 */
import { useEffect, useMemo, useState } from "react";
import {
  CATEGORIAS,
  FORNECEDORES,
  nomeCategoria,
  lerCsv,
  numeroBR,
  converterLinhas,
  resumirOrcamento,
  verificarCompatibilidade,
  sugerir,
  opcaoVazia,
  registrar,
  atualizarPrecos,
  precoLinha,
  type CategoriaCatalogo,
  type ItemCatalogo,
  type OpcaoEquipamentos,
  type LinhaOrcamento,
  type ResultadoImportacao,
  type Sugestao,
} from "@/lib/catalogo";
import { useEstado, salvar, salvarConfig, novoId, meuId, nomesUsuarios, lerContaIA, temIA, baixar, temDownloads } from "./store";
import { propostasVisiveis } from "./store";
import { useCatalogo, situacaoRotina, useAgora, pedirConsulta, tomarConsultaPedida, iniciarCatalogo, salvarImportacao, excluirImportacao, salvarOpcao, excluirOpcao, auditar, catalogoVigente } from "./catalogo-store";
import { S, T, Kpi, Aviso, Selo, moeda, num, useToast, Confirmar } from "./ui";

const DICA_FORNECEDOR: Record<string, string> = {
  "Aldo Solar": "kits, módulos, inversores, conectores, cabos, estruturas, proteções e acessórios",
  Belenus: "estruturas, fixadores, parafusos, suportes, componentes de montagem e acessórios",
  Fotus: "kits geradores, módulos, inversores, estruturas e acessórios",
};
const dataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const linkSeguro = (u?: string) => (u && /^https:\/\//i.test(u) ? u : undefined);
const agora = () => new Date().toISOString();

function Preco({ item, valor }: { item: ItemCatalogo; valor?: number | null }) {
  const v = valor === undefined ? item.preco : valor;
  if (v === null) return <span className="nao-inf">não informado</span>;
  return (
    <>
      {moeda(v)}
      {item.precoStatus !== "confirmado" && <small className="fict"> não confirmado</small>}
    </>
  );
}

function especificacao(i: ItemCatalogo): string {
  const e = i.esp;
  const p: string[] = [];
  if (e.potenciaWp) p.push(i.categoria === "kit" ? `${num(e.potenciaWp / 1000, 2)} kWp` : `${num(e.potenciaWp, 0)} Wp`);
  if (e.potenciaKw) p.push(`${num(e.potenciaKw, e.potenciaKw < 10 ? 2 : 1)} kW`);
  if (e.fases) p.push(e.fases === 3 ? "trifásico" : "monofásico");
  if (e.vocV) p.push(`Voc ${num(e.vocV, 1)} V`);
  if (e.iscA) p.push(`Isc ${num(e.iscA, 2)} A`);
  if (e.tensaoMaxCcV) p.push(`CC máx ${num(e.tensaoMaxCcV, 0)} V`);
  if (e.mpptMinV && e.mpptMaxV) p.push(`MPPT ${num(e.mpptMinV, 0)} a ${num(e.mpptMaxV, 0)} V`);
  if (e.nMppt) p.push(`${e.nMppt} MPPT`);
  if (e.capacidadeKwh) p.push(`${num(e.capacidadeKwh, 2)} kWh`);
  if (e.tensaoV) p.push(`${num(e.tensaoV, 1)} V`);
  if (e.secaoMm2) p.push(`${num(e.secaoMm2, 1)} mm²`);
  if (e.conector) p.push(e.conector);
  if (e.tipoTelhado) p.push(e.tipoTelhado);
  if (e.modulosPorConjunto) p.push(`${e.modulosPorConjunto} módulos/conjunto`);
  return p.join(" · ") || "não informado";
}
/** Campo numérico em que vazio = não informado (undefined). `aoSair` grava só ao sair do campo. */
function NumLivre({ rotulo, unidade, valor, onChange, aoSair, disabled }: { rotulo: string; unidade?: string; valor: number | undefined; onChange?: (v: number | undefined) => void; aoSair?: (v: number | undefined) => void; disabled?: boolean }) {
  const fmt = (v: number | undefined) => (v === undefined ? "" : String(v).replace(".", ","));
  const [txt, setTxt] = useState(fmt(valor));
  const [visto, setVisto] = useState(valor);
  const [foco, setFoco] = useState(false);
  if (!foco && visto !== valor) {
    setVisto(valor);
    setTxt(fmt(valor));
  }
  const ler = (t: string) => (t.trim() === "" ? undefined : numeroBR(t));
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <span className="num">
        <input
          inputMode="decimal"
          value={txt}
          disabled={disabled}
          onFocus={() => setFoco(true)}
          onChange={(e) => {
            setTxt(e.target.value);
            const v = ler(e.target.value);
            if (e.target.value.trim() === "" || v !== undefined) onChange?.(v);
          }}
          onBlur={() => {
            setFoco(false);
            const v = ler(txt);
            if (aoSair && v !== valor) aoSair(v);
          }}
        />
        {unidade && <small>{unidade}</small>}
      </span>
    </label>
  );
}

const disponib = (i: ItemCatalogo) => i.disponibilidade || (i.estoque !== undefined ? `${num(i.estoque, 0)} em estoque` : "não informado");

/* ---------------------------------------------------------------- página */

export function PaginaCatalogo() {
  const st = useEstado();
  const cat = useCatalogo();
  const toast = useToast();
  useEffect(() => {
    if (st.verCustos) iniciarCatalogo();
  }, [st.verCustos]);
  const itens = useMemo(() => catalogoVigente(cat.lotes), [cat.lotes]);
  const [pedida] = useState(() => tomarConsultaPedida());
  const [painel, setPainel] = useState<"" | "consulta">(pedida ? "consulta" : "");
  const [fornConsulta, setFornConsulta] = useState<string>(pedida ?? FORNECEDORES[0]);
  const abertoEm = useAgora();
  const [opId, setOpId] = useState("");
  const [comparar, setComparar] = useState<string[]>([]);
  const opcoes = Object.values(cat.opcoes).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  const op = cat.opcoes[opId] ?? opcoes[0];
  const porForn = [...new Set([...FORNECEDORES, ...itens.map((i) => i.fornecedor)])].map((f) => {
    const lote = Object.values(cat.lotes)
      .filter((l) => l.fornecedor === f)
      .sort((a, b) => b.consultadoEm.localeCompare(a.consultadoEm))[0];
    return { f, ultima: lote?.consultadoEm, origem: lote?.origem, n: itens.filter((i) => i.fornecedor === f).length };
  });

  if (!st.verCustos)
    return (
      <section className="pagina">
        <h1>Catálogo e orçamento de equipamentos</h1>
        <Aviso tipo="alerta">Preços de fornecedor são restritos. Peça ao responsável pela plataforma acesso de Editor.</Aviso>
      </section>
    );

  async function mexer(nova: OpcaoEquipamentos, acao: string) {
    const u = await meuId();
    const reg = registrar(nova, u, acao, agora());
    try {
      await salvarOpcao(reg);
      await auditar(`Orçamento "${reg.nome}": ${acao}`);
    } catch (e) {
      toast.erro(e);
    }
  }
  async function novaOpcao(nome?: string) {
    const o = opcaoVazia(novoId(), nome || `Opção ${opcoes.length + 1}`, agora(), await meuId());
    try {
      await salvarOpcao(o);
      await auditar("Opção de equipamentos criada", o.nome);
      setOpId(o.id);
      return o;
    } catch (e) {
      toast.erro(e);
    }
  }
  async function adicionar(i: ItemCatalogo, q = 1) {
    const alvo = op ?? (await novaOpcao());
    if (!alvo) return;
    const ex = alvo.linhas.find((l) => l.itemId === i.id);
    const linhas = ex ? alvo.linhas.map((l) => (l === ex ? { ...l, quantidade: l.quantidade + q } : l)) : [...alvo.linhas, { itemId: i.id, quantidade: q, item: i }];
    await mexer({ ...alvo, linhas }, `adicionado ${q} × ${i.descricao}${i.sku ? ` (SKU ${i.sku})` : ""}`);
    toast.ok(`Adicionado a "${alvo.nome}".`);
  }

  return (
    <section className="pagina catalogo-pag">
      {toast.el}
      <div className="cab-lista">
        <h1>Catálogo e orçamento de equipamentos</h1>
        <button onClick={() => setPainel(painel === "consulta" ? "" : "consulta")}>Atualizar preços (nova consulta)</button>
      </div>
      <ul className="fontes">
        {porForn.map((x) => (
          <li key={x.f}>
            <b>{x.f}</b>: {x.ultima ? <>última consulta {dataHora(x.ultima)} ({x.origem}) · {x.n} itens</> : "ainda não consultado"}
          </li>
        ))}
      </ul>
      <p className="sub">Preços de custo, visíveis só para o responsável e editores.</p>
      {cat.status === "erro" && <Aviso tipo="erro">{cat.erro}</Aviso>}
      {cat.status === "local" && <Aviso tipo="alerta">Armazenamento do Claude indisponível: o catálogo fica só nesta aba.</Aviso>}
      {porForn
        .filter((x) => x.ultima && abertoEm - Date.parse(x.ultima) > 7 * 864e5)
        .map((x) => (
          <Aviso key={x.f} tipo="alerta">
            {x.f}: a consulta mais recente é de {dataHora(x.ultima)}, há mais de 7 dias. Preços e disponibilidade podem ter mudado: consulte novamente antes de fechar o orçamento.
          </Aviso>
        ))}
      <Rotina
        agoraMs={abertoEm}
        onAtualizar={(f) => {
          setFornConsulta(f);
          setPainel("consulta");
        }}
        toast={toast}
      />
      {(painel === "consulta" || (cat.status === "ok" && !itens.length)) && <Consulta key={fornConsulta} fornecedorInicial={fornConsulta} podeEscrever={st.podeEscrever} onFechar={() => setPainel("")} onToast={toast} />}
      <Busca itens={itens} comparar={comparar} setComparar={setComparar} onAdicionar={adicionar} podeEscrever={st.podeEscrever} nomeOpcao={op?.nome} />
      {comparar.length >= 2 && <Comparacao itens={itens.filter((i) => comparar.includes(i.id))} onLimpar={() => setComparar([])} />}
      <Orcamento op={op} opcoes={opcoes} catalogo={itens} setOpId={setOpId} novaOpcao={novaOpcao} mexer={mexer} podeEscrever={st.podeEscrever} toast={toast} />
      {opcoes.length >= 2 && <CompararOpcoes opcoes={opcoes} />}
      <Importacoes podeEscrever={st.podeEscrever} toast={toast} />
      <Auditoria />
    </section>
  );
}

/* ---------------------------------------------------------- rotina diária */

export const ROTINA_PADRAO = { ativa: true, horario: "07:00", fornecedores: [...FORNECEDORES] as string[] };

function Rotina({ agoraMs, onAtualizar, toast }: { agoraMs: number; onAtualizar: (f: string) => void; toast: Toast }) {
  const st = useEstado();
  const cat = useCatalogo();
  const cfg = st.rotinaCatalogo ?? ROTINA_PADRAO;
  const [editar, setEditar] = useState(false);
  const [rasc, setRasc] = useState(cfg);
  const sit = situacaoRotina(cfg, cat.lotes, agoraMs);
  async function gravar() {
    try {
      await salvarConfig("rotinaCatalogo", { ...rasc, atualizadoEm: agora() });
      await auditar("Rotina diária de catálogos alterada", `${rasc.ativa ? "ativa" : "desativada"}, ${rasc.horario}, ${rasc.fornecedores.join(" e ")}`);
      setEditar(false);
      toast.ok("Rotina salva.");
    } catch (e) {
      toast.erro(e);
    }
  }
  return (
    <div className="cartao rotina">
      <div className="cab-lista">
        <h2>Rotina diária de atualização</h2>
        {st.podeEscrever && !editar && (
          <button className="link" onClick={() => (setRasc(cfg), setEditar(true))}>
            Configurar
          </button>
        )}
      </div>
      {!cfg.ativa ? (
        <p className="sub">Rotina desativada.</p>
      ) : (
        <>
          <p className="sub">
            Todo dia a partir das {cfg.horario}: {cfg.fornecedores.join(" e ")}. Vale a consulta feita no dia (data e hora da consulta no portal). Se passar do horário sem a consulta do dia, o Painel avisa.
          </p>
          <ul className="rotina-lista">
            {sit.map((x) => (
              <li key={x.fornecedor}>
                <Selo cor={x.estado === "em_dia" ? "verde" : x.estado === "aguardando" ? "cinza" : "amarelo"}>
                  {x.estado === "em_dia" ? "em dia" : x.estado === "aguardando" ? `hoje às ${cfg.horario}` : "pendente"}
                </Selo>{" "}
                <b>{x.fornecedor}</b>{" "}
                <small className="sub">{x.ultima ? `última consulta ${dataHora(x.ultima)}` : "nunca consultado"}</small>
                {!x.emDia && st.podeEscrever && (
                  <button className="link" onClick={() => onAtualizar(x.fornecedor)}>
                    Atualizar agora
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="sub nota">
        Aqui no Claude a rotina organiza e cobra a atualização diária, mas quem traz os dados do portal é você: planilha, tabela ou print. Na versão para servidor, uma tarefa agendada consulta os dois
        fornecedores sozinha todos os dias, assim que houver API oficial e credenciais configuradas.
      </p>
      {editar && (
        <div className="g3">
          <label className="check">
            <input type="checkbox" checked={rasc.ativa} onChange={(e) => setRasc({ ...rasc, ativa: e.target.checked })} /> Rotina ativa
          </label>
          <label className="campo">
            <span>Horário</span>
            <input type="time" value={rasc.horario} onChange={(e) => setRasc({ ...rasc, horario: e.target.value || "07:00" })} />
          </label>
          <div className="campo">
            <span>Fornecedores</span>
            {FORNECEDORES.map((f) => (
              <label key={f} className="check">
                <input type="checkbox" checked={rasc.fornecedores.includes(f)} onChange={(e) => setRasc({ ...rasc, fornecedores: e.target.checked ? [...rasc.fornecedores, f] : rasc.fornecedores.filter((x) => x !== f) })} /> {f}
              </label>
            ))}
          </div>
          <div className="acoes">
            <button className="sec" onClick={() => setEditar(false)}>
              Cancelar
            </button>
            <button onClick={gravar} disabled={rasc.ativa && !rasc.fornecedores.length}>
              Salvar rotina
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Aviso do Painel: atualização diária pendente (só para quem vê custos). */
export function AvisoRotina() {
  const st = useEstado();
  const cat = useCatalogo();
  const agoraMs = useAgora();
  useEffect(() => {
    if (st.verCustos) iniciarCatalogo();
  }, [st.verCustos]);
  if (!st.verCustos || cat.status !== "ok") return null;
  const pend = situacaoRotina(st.rotinaCatalogo ?? ROTINA_PADRAO, cat.lotes, agoraMs).filter((x) => x.pendente);
  if (!pend.length) return null;
  return (
    <Aviso tipo="alerta">
      Atualização diária do catálogo pendente: {pend.map((x) => `${x.fornecedor} (${x.ultima ? `última em ${dataHora(x.ultima)}` : "nunca consultado"})`).join("; ")}.{" "}
      <a href="#catalogo" onClick={() => pedirConsulta(pend[0].fornecedor)}>
        Atualizar agora
      </a>
    </Aviso>
  );
}

/* ---------------------------------------------------------- consulta/importação */

type Toast = ReturnType<typeof useToast>;
const INSTRUCAO_IA = `Você lê prints ou fotos do portal de um distribuidor de equipamentos solares (catálogo, carrinho ou orçamento).
Extraia SOMENTE o que está escrito na imagem, um objeto por produto visível. Nunca estime, complete ou invente valores: o que não estiver legível fica null.
Responda JSON: {"itens":[{"sku":string|null,"marca":string|null,"modelo":string|null,"descricao":string,"categoria":string|null,
"preco":number|null (preço unitário em reais),"disponibilidade":string|null,"estoque":number|null,"condicoes":string|null,"url":string|null,
"potencia_wp":number|null,"potencia_kw":number|null,"voc":number|null,"vmp":number|null,"isc":number|null,"imp":number|null,
"tensao_max_cc":number|null,"mppt_min":number|null,"mppt_max":number|null,"n_mppt":number|null,"corrente_max_mppt":number|null,
"fases":number|null,"capacidade_kwh":number|null,"tensao":number|null,"secao_mm2":number|null,"conector":string|null,"tipo_telhado":string|null,"unidade":string|null,
"composicao":string|null (só para kits: o conteúdo listado, um item por parte, separados por ";", ex.: "8x Módulo X 585 W; 1x Inversor Y 5 kW")}],
"data_hora_tela":string|null}`;

function Consulta({ fornecedorInicial, podeEscrever, onFechar, onToast }: { fornecedorInicial: string; podeEscrever: boolean; onFechar: () => void; onToast: Toast }) {
  const [modo, setModo] = useState<"planilha" | "colar" | "print">("planilha");
  const [fornecedor, setFornecedor] = useState<string>(fornecedorInicial);
  const [texto, setTexto] = useState("");
  const [arquivo, setArquivo] = useState("");
  const [quando, setQuando] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16));
  const [res, setRes] = useState<ResultadoImportacao | null>(null);
  const [conferido, setConferido] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const consultadoEm = new Date(quando).toISOString();

  const origem = modo === "planilha" ? `Planilha ${arquivo || "importada"}` : modo === "colar" ? "Tabela copiada do portal" : `Print do portal lido por IA${conferido ? ", conferido" : ", não conferido"}`;
  function converter(linhas: Record<string, unknown>[], confirmado: boolean) {
    const r = converterLinhas(linhas, { fornecedor, origem, consultadoEm, confirmado, novoId });
    setRes(r);
    if (!r.itens.length) onToast.erro("Nenhum item reconhecido. Confira se a primeira linha tem os nomes das colunas.");
  }
  async function lerPrints(files: FileList | null) {
    if (!files?.length) return;
    setLendo(true);
    try {
      const out = (await lerContaIA([...files], INSTRUCAO_IA)) as { itens?: Record<string, unknown>[] };
      const linhas = (out?.itens ?? []).map((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)));
      converter(linhas, false);
      await auditar("Print do portal lido por IA", `${files.length} imagem(ns), ${linhas.length} itens reconhecidos`);
    } catch (e) {
      onToast.erro(e);
    }
    setLendo(false);
  }
  async function gravar() {
    if (!res?.itens.length) return;
    setSalvando(true);
    const itens = modo === "print" ? res.itens.map((i) => ({ ...i, origem, precoStatus: conferido && i.preco !== null ? ("confirmado" as const) : ("nao_confirmado" as const) })) : res.itens.map((i) => ({ ...i, origem }));
    try {
      await salvarImportacao(itens, { fornecedor, origem, consultadoEm });
      onToast.ok(`${itens.length} itens gravados no catálogo.`);
      setRes(null);
      setTexto("");
      onFechar();
    } catch (e) {
      onToast.erro(e);
    }
    setSalvando(false);
  }
  const porCat = res ? CATEGORIAS.map(([c, n]) => [n, res.itens.filter((i) => i.categoria === c).length] as const).filter(([, q]) => q) : [];

  return (
    <div className="cartao consulta">
      <h2>Nova consulta a fornecedor</h2>
      <Aviso tipo="alerta">
        <b>Consulta automática à {fornecedor}: depende de credencial e de API oficial.</b> Aldo Solar, Belenus e Fotus não publicam API para integradores, e esta versão dentro do Claude não guarda usuário e
        senha. Entre no portal do fornecedor com o seu login e traga os dados por planilha, tabela copiada ou print. Se o portal pedir código ou CAPTCHA, conclua no próprio site e depois volte aqui.
      </Aviso>
      {!podeEscrever ? (
        <Aviso tipo="erro">Seu acesso é somente leitura.</Aviso>
      ) : (
        <>
          <div className="abas-mini" role="tablist">
            {(
              [
                ["planilha", "Planilha (CSV)"],
                ["colar", "Colar tabela"],
                ["print", "Print ou foto (IA)"],
              ] as const
            ).map(([k, t]) => (
              <button key={k} role="tab" aria-selected={modo === k} className={modo === k ? "" : "sec"} onClick={() => (setModo(k), setRes(null))}>
                {t}
              </button>
            ))}
          </div>
          <div className="g3">
            <S rotulo="Fornecedor" valor={fornecedor} opcoes={FORNECEDORES.map((f) => [f, f] as [string, string])} onChange={(v) => (setFornecedor(v), setRes(null))} />
            <label className="campo">
              <span>Data e hora da consulta no portal</span>
              <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
            </label>
          </div>
          <p className="sub">Na {fornecedor}, consulte: {DICA_FORNECEDOR[fornecedor] ?? "os itens do projeto"}.</p>
          {modo === "planilha" && (
            <label className="campo">
              <span>Arquivo .csv exportado (colunas como Código, Produto, Marca, Preço, Estoque, Link, Potência…)</span>
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setArquivo(f.name);
                  converter(lerCsv(await f.text()), true);
                }}
              />
            </label>
          )}
          {modo === "colar" && (
            <>
              <T rotulo="Selecione a tabela no portal, copie (Ctrl+C) e cole aqui, com a linha de títulos" valor={texto} onChange={setTexto} longo />
              <button className="sec" disabled={!texto.trim()} onClick={() => converter(lerCsv(texto), true)}>
                Reconhecer itens
              </button>
            </>
          )}
          {modo === "print" && (
            <>
              {!temIA() && <Aviso tipo="alerta">Leitura por IA indisponível nesta visualização.</Aviso>}
              <label className="campo">
                <span>Prints ou fotos das páginas de produto, catálogo ou carrinho (até 5)</span>
                <input type="file" accept="image/*" multiple disabled={!temIA() || lendo} onChange={(e) => lerPrints(e.target.files)} />
              </label>
              {lendo && <p className="sub">Lendo as imagens…</p>}
            </>
          )}
          {res && (
            <div className="previa">
              <h3>
                Prévia ({fornecedor}): {res.itens.length} itens{res.ignoradas.length ? `, ${res.ignoradas.length} linhas ignoradas` : ""}
              </h3>
              <p className="sub">{porCat.map(([n, q]) => `${n}: ${q}`).join(" · ")}</p>
              {modo === "print" && (
                <label className="check">
                  <input type="checkbox" checked={conferido} onChange={(e) => setConferido(e.target.checked)} /> Conferi item a item com o portal (sem isso, os preços ficam como “não confirmado”)
                </label>
              )}
              <div className="scroll">
                <table className="tab">
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th>Item</th>
                      <th>Especificação</th>
                      <th>Preço</th>
                      <th>Disponibilidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.itens.slice(0, 30).map((i) => (
                      <tr key={i.id}>
                        <td>{nomeCategoria(i.categoria)}</td>
                        <td>
                          {i.descricao}
                          {i.sku && <small className="sub"> · {i.sku}</small>}
                        </td>
                        <td>{especificacao(i)}</td>
                        <td>
                          <Preco item={modo === "print" ? { ...i, precoStatus: conferido ? "confirmado" : "nao_confirmado" } : i} />
                        </td>
                        <td>{disponib(i)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {res.itens.length > 30 && <p className="sub">Mostrando 30 de {res.itens.length}.</p>}
              <div className="acoes">
                <button className="sec" onClick={() => setRes(null)}>
                  Descartar
                </button>
                <button disabled={salvando || !res.itens.length} onClick={gravar}>
                  {salvando ? "Gravando…" : "Gravar no catálogo"}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- busca */

function Busca({ itens, comparar, setComparar, onAdicionar, podeEscrever, nomeOpcao }: { itens: ItemCatalogo[]; comparar: string[]; setComparar: (v: string[]) => void; onAdicionar: (i: ItemCatalogo, q?: number) => void; podeEscrever: boolean; nomeOpcao?: string }) {
  const [q, setQ] = useState("");
  const [catF, setCatF] = useState<CategoriaCatalogo | "">("");
  const [marca, setMarca] = useState("");
  const [forn, setForn] = useState("");
  const fornecedores = [...new Set(itens.map((i) => i.fornecedor))].sort();
  const [potMin, setPotMin] = useState<number | undefined>();
  const [potMax, setPotMax] = useState<number | undefined>();
  const [precoMax, setPrecoMax] = useState<number | undefined>();
  const [disp, setDisp] = useState<"" | "com_preco" | "estoque">("");
  const [ord, setOrd] = useState<"preco" | "potencia" | "descricao" | "rwp">("preco");
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const marcas = [...new Set(itens.map((i) => i.marca).filter(Boolean) as string[])].sort();
  const pot = (i: ItemCatalogo) => i.esp.potenciaWp ?? (i.esp.potenciaKw ? i.esp.potenciaKw * 1000 : undefined);
  const termos = q
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  const lista = itens
    .filter((i) => !catF || i.categoria === catF)
    .filter((i) => !marca || i.marca === marca)
    .filter((i) => !forn || i.fornecedor === forn)
    .filter((i) => {
      if (!termos.length) return true;
      const s = `${i.descricao} ${i.marca ?? ""} ${i.modelo ?? ""} ${i.sku ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      return termos.every((t) => s.includes(t));
    })
    .filter((i) => (potMin === undefined || (pot(i) ?? -1) >= potMin) && (potMax === undefined || (pot(i) ?? Infinity) <= potMax))
    .filter((i) => precoMax === undefined || (i.preco !== null && i.preco <= precoMax))
    .filter((i) => (disp === "com_preco" ? i.preco !== null : disp === "estoque" ? (i.estoque ?? 0) > 0 || /estoque|disponível|disponivel|pronta/i.test(i.disponibilidade ?? "") : true))
    .sort((a, b) => {
      if (ord === "descricao") return a.descricao.localeCompare(b.descricao);
      if (ord === "potencia") return (pot(b) ?? 0) - (pot(a) ?? 0);
      const k = (i: ItemCatalogo) => (i.preco === null ? Infinity : ord === "rwp" ? (i.esp.potenciaWp ? i.preco / i.esp.potenciaWp : Infinity) : i.preco);
      return k(a) - k(b);
    });
  const unidadePot = catF === "modulo" || catF === "kit" ? "Wp" : "W";

  return (
    <div className="cartao">
      <h2>Consulta de equipamentos</h2>
      <div className="filtros-cat">
        <label className="campo busca">
          <span>Buscar</span>
          <input type="search" value={q} placeholder="marca, modelo, SKU ou descrição" onChange={(e) => setQ(e.target.value)} />
        </label>
        <S rotulo="Fornecedor" valor={forn} opcoes={[["", "Todos"], ...fornecedores.map((f) => [f, f] as [string, string])]} onChange={setForn} />
        <S rotulo="Categoria" valor={catF} opcoes={[["", "Todas"], ...CATEGORIAS]} onChange={setCatF} />
        <S rotulo="Marca" valor={marca} opcoes={[["", "Todas"], ...marcas.map((m) => [m, m] as [string, string])]} onChange={setMarca} />
        <NumLivre rotulo="Potência mínima" unidade={unidadePot} valor={potMin} onChange={setPotMin} />
        <NumLivre rotulo="Potência máxima" unidade={unidadePot} valor={potMax} onChange={setPotMax} />
        <NumLivre rotulo="Preço até" unidade="R$" valor={precoMax} onChange={setPrecoMax} />
        <S
          rotulo="Disponibilidade"
          valor={disp}
          opcoes={[
            ["", "Todos"],
            ["com_preco", "Com preço informado"],
            ["estoque", "Com estoque informado"],
          ]}
          onChange={setDisp}
        />
        <S
          rotulo="Ordenar por"
          valor={ord}
          opcoes={[
            ["preco", "Menor preço"],
            ["rwp", "Menor R$/Wp"],
            ["potencia", "Maior potência"],
            ["descricao", "Descrição"],
          ]}
          onChange={setOrd}
        />
      </div>
      <p className="sub">
        {lista.length} de {itens.length} itens. Marque dois ou mais para comparar.{nomeOpcao && ` “Adicionar” inclui em: ${nomeOpcao}.`}
      </p>
      {lista.length ? (
        <div className="scroll">
          <table className="tab stack cat-res">
            <thead>
              <tr>
                <th aria-label="Comparar" />
                <th>Item</th>
                <th>Especificação</th>
                <th>Preço unit.</th>
                <th>Disponibilidade</th>
                <th>Consultado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.slice(0, 200).map((i) => (
                <tr key={i.id}>
                  <td>
                    <input type="checkbox" aria-label={`Comparar ${i.descricao}`} checked={comparar.includes(i.id)} onChange={(e) => setComparar(e.target.checked ? [...comparar, i.id].slice(-5) : comparar.filter((x) => x !== i.id))} />
                  </td>
                  <td>
                    <span className="forn">{i.fornecedor}</span> <b>{i.descricao}</b>
                    <small className="sub">
                      {" "}
                      {nomeCategoria(i.categoria)}
                      {i.marca && ` · ${i.marca}`}
                      {i.modelo && ` ${i.modelo}`}
                      {i.sku && ` · SKU ${i.sku}`}
                    </small>
                    {linkSeguro(i.url) && (
                      <>
                        {" "}
                        <a href={linkSeguro(i.url)} target="_blank" rel="noreferrer noopener">
                          ver no site
                        </a>
                      </>
                    )}
                  </td>
                  <td>{especificacao(i)}</td>
                  <td>
                    <Preco item={i} />
                    {i.condicoes && <small className="sub"> · {i.condicoes}</small>}
                  </td>
                  <td>{disponib(i)}</td>
                  <td>
                    <small>{dataHora(i.consultadoEm)}</small>
                  </td>
                  <td className="acoes-l">
                    {podeEscrever && (
                      <span className="add-qtd">
                        <input type="number" min={1} aria-label="Quantidade" value={qtd[i.id] ?? 1} onChange={(e) => setQtd({ ...qtd, [i.id]: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
                        <button className="link" onClick={() => onAdicionar(i, qtd[i.id] ?? 1)}>
                          Adicionar
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {lista.length > 200 && <p className="sub">Mostrando 200 de {lista.length}: refine a busca.</p>}
        </div>
      ) : (
        <p className="sub">{itens.length ? "Nenhum item com esses filtros." : "Catálogo vazio: faça a primeira consulta à Aldo Solar."}</p>
      )}
    </div>
  );
}

function Comparacao({ itens, onLimpar }: { itens: ItemCatalogo[]; onLimpar: () => void }) {
  const linhas: [string, (i: ItemCatalogo) => React.ReactNode][] = [
    ["Fornecedor", (i) => i.fornecedor],
    ["Categoria", (i) => nomeCategoria(i.categoria)],
    ["Marca / modelo", (i) => [i.marca, i.modelo].filter(Boolean).join(" ") || "não informado"],
    ["SKU", (i) => i.sku || "não informado"],
    ["Preço unitário", (i) => <Preco item={i} />],
    ["Potência", (i) => (i.esp.potenciaWp ? `${num(i.esp.potenciaWp, 0)} Wp` : i.esp.potenciaKw ? `${num(i.esp.potenciaKw, 2)} kW` : "não informado")],
    ["R$ por Wp", (i) => (i.preco !== null && i.esp.potenciaWp ? moeda(i.preco / i.esp.potenciaWp) : "—")],
    ["R$ por kW", (i) => (i.preco !== null && i.esp.potenciaKw ? moeda(i.preco / i.esp.potenciaKw) : "—")],
    ["Especificação", (i) => especificacao(i)],
    ["Disponibilidade", disponib],
    ["Condições", (i) => i.condicoes || "não informado"],
    ["Consultado em", (i) => dataHora(i.consultadoEm)],
    ["Origem", (i) => i.origem],
  ];
  return (
    <div className="cartao">
      <div className="cab-lista">
        <h2>Comparação</h2>
        <button className="sec" onClick={onLimpar}>
          Limpar
        </button>
      </div>
      <div className="scroll">
        <table className="tab comp">
          <thead>
            <tr>
              <th />
              {itens.map((i) => (
                <th key={i.id}>{i.descricao}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map(([r, f]) => (
              <tr key={r}>
                <th>{r}</th>
                {itens.map((i) => (
                  <td key={i.id}>{f(i)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- orçamento */

function Orcamento({
  op,
  opcoes,
  catalogo,
  setOpId,
  novaOpcao,
  mexer,
  podeEscrever,
  toast,
}: {
  op?: OpcaoEquipamentos;
  opcoes: OpcaoEquipamentos[];
  catalogo: ItemCatalogo[];
  setOpId: (id: string) => void;
  novaOpcao: (nome?: string) => Promise<OpcaoEquipamentos | undefined>;
  mexer: (o: OpcaoEquipamentos, acao: string) => Promise<void>;
  podeEscrever: boolean;
  toast: Toast;
}) {
  const st = useEstado();
  const [apagar, setApagar] = useState(false);
  const [ajuste, setAjuste] = useState<{ idx: number; preco?: number; motivo: string } | null>(null);
  const [sub, setSub] = useState<number | null>(null);
  const [verHist, setVerHist] = useState(false);
  const [alvo, setAlvo] = useState<number | undefined>();
  const [tipo, setTipo] = useState<"ongrid" | "offgrid" | "hibrido">("ongrid");
  const [aplicar, setAplicar] = useState("");
  const [tMin, setTMin] = useState<number | undefined>(10);
  const resumo = op ? resumirOrcamento(op.linhas, op.encargos) : null;
  const verif = op ? verificarCompatibilidade(op.linhas, { tMinC: tMin ?? 10, tCelulaMaxC: 70, razaoMin: 0.8, razaoMax: 1.35 }) : [];
  const proposta = op?.propostaId ? st.propostas[op.propostaId] : undefined;
  const kwpAlvo = alvo ?? proposta?.resumo.kwp;
  const sugestoes = kwpAlvo ? sugerir(catalogo, kwpAlvo, tipo, { tMinC: tMin ?? 10, tCelulaMaxC: 70, razaoMin: 0.8, razaoMax: 1.35 }, 6) : [];
  const bloqueado = !podeEscrever;

  if (!op)
    return (
      <div className="cartao">
        <h2>Orçamento de equipamentos</h2>
        <p className="sub">Crie uma opção para montar a lista de equipamentos. Você pode salvar várias opções e compará-las.</p>
        {podeEscrever && <button onClick={() => novaOpcao()}>Nova opção</button>}
      </div>
    );

  const setLinhas = (linhas: LinhaOrcamento[], acao: string) => mexer({ ...op, linhas }, acao);
  async function exportar() {
    if (!op || !resumo) return;
    const cab = ["Fornecedor", "Categoria", "SKU", "Marca", "Modelo", "Descrição", "Quantidade", "Preço unitário", "Situação do preço", "Subtotal", "Disponibilidade", "Consultado em", "Origem", "Link"];
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const fmt = (n: number | null) => (n === null ? "não informado" : n.toFixed(2).replace(".", ","));
    const linhas = op.linhas.map((l) => {
      const p = precoLinha(l);
      return [l.item.fornecedor, nomeCategoria(l.item.categoria), l.item.sku, l.item.marca, l.item.modelo, l.item.descricao, l.quantidade, fmt(p), l.precoManual !== undefined ? `ajuste manual: ${l.motivoAjuste ?? ""}` : l.item.precoStatus === "confirmado" ? "confirmado" : "não confirmado", fmt(p === null ? null : p * l.quantidade), disponib(l.item), dataHora(l.item.consultadoEm), l.item.origem, linkSeguro(l.item.url) ?? ""];
    });
    const enc = (n: string, v: number | null) => ["", "Encargo", "", "", "", n, "", "", op.encargos.inclusoNoPreco ? "incluso no preço" : v === null ? "não confirmado" : "informado", fmt(op.encargos.inclusoNoPreco ? 0 : v)];
    const csv = [cab, ...linhas, enc("Frete", op.encargos.frete), enc("Impostos", op.encargos.impostos), enc("Outros encargos", op.encargos.outros), ...resumo.porFornecedor.map((f) => ["", `Subtotal ${f.fornecedor}`, "", "", "", "", "", "", "", fmt(f.subtotal)]), ["", "Total", "", "", "", "", "", "", "", fmt(resumo.totalGeral)]].map((r) => r.map(esc).join(";")).join("\r\n");
    try {
      await baixar(`equipamentos-${op.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-")}.csv`, new Blob(["﻿" + csv], { type: "text/csv" }));
      await auditar(`Orçamento "${op.nome}" exportado`);
    } catch (e) {
      toast.erro(e);
    }
  }
  async function aplicarNaProposta() {
    const p = st.propostas[aplicar];
    if (!p || !op || !resumo) return;
    const mod = op.linhas.find((l) => l.item.categoria === "modulo");
    const inv = op.linhas.find((l) => l.item.categoria === "inversor_ongrid" || l.item.categoria === "inversor_offgrid" || l.item.categoria === "inversor_hibrido");
    const bat = op.linhas.find((l) => l.item.categoria === "bateria");
    const e = structuredClone(p.estado);
    const eq = (l: LinhaOrcamento) => ({ descricao: [l.item.marca, l.item.modelo || l.item.descricao].filter(Boolean).join(" "), custo: precoLinha(l) ?? 0, manual: true });
    if (mod) e.equipamentos.modulo = { ...eq(mod), potenciaWp: mod.item.esp.potenciaWp, areaM2: mod.item.esp.areaM2 ?? e.equipamentos.modulo.areaM2 };
    if (inv) e.equipamentos.inversor = { ...eq(inv), potenciaKw: inv.item.esp.potenciaKw };
    if (bat) e.equipamentos.bateria = { ...eq(bat), capacidadeKwh: bat.item.esp.capacidadeKwh, tensaoV: bat.item.esp.tensaoV };
    if (e.custosKit) e.custosKit = { ...e.custosKit, valorKit: { valor: Math.round(resumo.totalGeral * 100) / 100, base: "total" } };
    try {
      await salvar("propostas", { ...p, estado: e, atualizadoEm: agora(), versao: (p.versao ?? 1) + 1 });
      await mexer({ ...op, propostaId: p.id }, `aplicado à proposta ${p.codigo}${e.custosKit ? ` (valor do kit ${moeda(resumo.totalGeral)})` : ""}`);
      toast.ok(`Aplicado à proposta ${p.codigo}. Revise a aba Custos: o dimensionamento recalcula a quantidade de módulos.`);
    } catch (er) {
      toast.erro(er);
    }
  }
  const usarSugestao = (s: Sugestao) => {
    const outros = op.linhas.filter((l) => l.item.categoria !== "modulo" && !/inversor/.test(l.item.categoria) && l.item.categoria !== "microinversor");
    setLinhas(
      [{ itemId: s.modulo.id, quantidade: s.nModulos, item: s.modulo }, { itemId: s.inversor.id, quantidade: s.nInversores, item: s.inversor }, ...outros],
      `sugestão aplicada: ${s.nModulos} × ${s.modulo.descricao} + ${s.nInversores} × ${s.inversor.descricao}`,
    );
  };
  const cores: Record<string, string> = { ok: "verde", aviso: "amarelo", erro: "vermelho", insuficiente: "cinza" };
  const rotNivel: Record<string, string> = { ok: "ok", aviso: "atenção", erro: "incompatível", insuficiente: "dados insuficientes" };

  return (
    <div className="cartao orc">
      {apagar && (
        <Confirmar
          texto={`Excluir a opção "${op.nome}"?`}
          onNao={() => setApagar(false)}
          onSim={async () => {
            setApagar(false);
            try {
              await excluirOpcao(op.id, op.nome);
              setOpId("");
            } catch (e) {
              toast.erro(e);
            }
          }}
        />
      )}
      <div className="cab-lista">
        <h2>Orçamento de equipamentos</h2>
        <div className="acoes">
          {podeEscrever && (
            <button className="sec" onClick={() => novaOpcao()}>
              Nova opção
            </button>
          )}
          {podeEscrever && (
            <button
              className="sec"
              onClick={async () => {
                const c = await novaOpcao(`${op.nome} (cópia)`);
                if (c) await mexer({ ...c, linhas: structuredClone(op.linhas), encargos: { ...op.encargos } }, `copiado de "${op.nome}"`);
              }}
            >
              Duplicar
            </button>
          )}
          {temDownloads() && (
            <button className="sec" onClick={exportar} disabled={!op.linhas.length}>
              Exportar lista (CSV)
            </button>
          )}
        </div>
      </div>
      <div className="g3">
        <S rotulo="Opção" valor={op.id} opcoes={opcoes.map((o) => [o.id, o.nome] as [string, string])} onChange={setOpId} />
        <label className="campo">
          <span>Nome da opção</span>
          <input
            key={op.id + op.nome}
            defaultValue={op.nome}
            disabled={bloqueado}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== op.nome) mexer({ ...op, nome: v }, `renomeada de "${op.nome}" para "${v}"`);
            }}
          />
        </label>
      </div>
      {op.linhas.length ? (
        <div className="scroll">
          <table className="tab stack">
            <thead>
              <tr>
                <th>Item</th>
                <th>Qtd.</th>
                <th>Preço unit.</th>
                <th>Subtotal</th>
                <th>Disponibilidade</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {op.linhas.map((l, idx) => {
                const p = precoLinha(l);
                const alternativas = catalogo.filter((i) => i.categoria === l.item.categoria && i.id !== l.itemId);
                return (
                  <tr key={l.itemId + idx}>
                    <td>
                      <span className="forn">{l.item.fornecedor}</span> <b>{l.item.descricao}</b>
                      <small className="sub">
                        {" "}
                        {nomeCategoria(l.item.categoria)}
                        {l.item.sku && ` · SKU ${l.item.sku}`} · consultado {dataHora(l.item.consultadoEm)}
                      </small>
                      {sub === idx && (
                        <select
                          aria-label="Substituir por"
                          defaultValue=""
                          onChange={(e) => {
                            const n = alternativas.find((i) => i.id === e.target.value);
                            setSub(null);
                            if (n) setLinhas(op.linhas.map((x, j) => (j === idx ? { itemId: n.id, quantidade: x.quantidade, item: n } : x)), `substituído ${l.item.descricao} por ${n.descricao}`);
                          }}
                        >
                          <option value="">Substituir por…</option>
                          {alternativas.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.fornecedor} · {i.descricao} · {i.preco === null ? "sem preço" : moeda(i.preco)}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        className="qtd"
                        min={1}
                        aria-label="Quantidade"
                        disabled={bloqueado}
                        key={`${l.itemId}-${l.quantidade}`}
                        defaultValue={l.quantidade}
                        onBlur={(e) => {
                          const v = Math.max(1, Math.round(Number(e.target.value) || 1));
                          if (v !== l.quantidade) setLinhas(op.linhas.map((x, j) => (j === idx ? { ...x, quantidade: v } : x)), `quantidade de ${l.item.descricao}: ${l.quantidade} → ${v}`);
                        }}
                      />
                    </td>
                    <td>
                      <Preco item={l.item} valor={p} />
                      {l.precoManual !== undefined && (
                        <small className="fict" title={l.motivoAjuste}>
                          {" "}
                          ajuste manual
                        </small>
                      )}
                    </td>
                    <td>{p === null ? <span className="nao-inf">não informado</span> : moeda(p * l.quantidade)}</td>
                    <td>{disponib(l.item)}</td>
                    <td className="acoes-l">
                      {podeEscrever && (
                        <>
                          <button className="link" onClick={() => setSub(sub === idx ? null : idx)} disabled={!alternativas.length}>
                            Substituir
                          </button>
                          <button className="link" onClick={() => setAjuste({ idx, preco: p ?? undefined, motivo: l.motivoAjuste ?? "" })}>
                            Ajustar preço
                          </button>
                          <button className="link" onClick={() => setLinhas(op.linhas.filter((_, j) => j !== idx), `removido ${l.item.descricao}`)}>
                            Remover
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sub">Nenhum equipamento nesta opção. Use “Adicionar” na consulta ou uma sugestão abaixo.</p>
      )}
      {ajuste && (
        <div className="cartao ajuste">
          <h3>Ajuste manual de preço: {op.linhas[ajuste.idx]?.item.descricao}</h3>
          <p className="sub">Use só com cotação ou negociação documentada. O ajuste fica no histórico com quem fez e por quê.</p>
          <div className="g3">
            <NumLivre rotulo="Preço unitário" unidade="R$" valor={ajuste.preco} onChange={(v) => setAjuste({ ...ajuste, preco: v })} />
            <T rotulo="Motivo (obrigatório)" valor={ajuste.motivo} onChange={(v) => setAjuste({ ...ajuste, motivo: v })} />
          </div>
          <div className="acoes">
            <button className="sec" onClick={() => setAjuste(null)}>
              Cancelar
            </button>
            {op.linhas[ajuste.idx]?.precoManual !== undefined && (
              <button
                className="sec"
                onClick={() => {
                  const l = op.linhas[ajuste.idx];
                  setAjuste(null);
                  setLinhas(op.linhas.map((x, j) => (j === ajuste.idx ? { ...x, precoManual: undefined, motivoAjuste: undefined } : x)), `ajuste de preço removido em ${l.item.descricao}`);
                }}
              >
                Voltar ao preço consultado
              </button>
            )}
            <button
              disabled={ajuste.preco === undefined || ajuste.preco < 0 || !ajuste.motivo.trim()}
              onClick={() => {
                const l = op.linhas[ajuste.idx];
                setAjuste(null);
                setLinhas(
                  op.linhas.map((x, j) => (j === ajuste.idx ? { ...x, precoManual: ajuste.preco, motivoAjuste: ajuste.motivo.trim() } : x)),
                  `preço de ${l.item.descricao}: ${l.item.preco === null ? "não informado" : moeda(l.item.preco)} → ${moeda(ajuste.preco!)} (${ajuste.motivo.trim()})`,
                );
              }}
            >
              Salvar ajuste
            </button>
          </div>
        </div>
      )}
      {resumo && (
        <>
          <div className="kpis">
            <Kpi rotulo="Equipamentos" valor={moeda(resumo.totalEquipamentos)} sub={resumo.totalNaoConfirmado > 0 ? `${moeda(resumo.totalNaoConfirmado)} não confirmado` : "preços confirmados"} />
            <Kpi rotulo="Encargos informados" valor={op.encargos.inclusoNoPreco ? "inclusos" : moeda(resumo.encargosConfirmados)} sub={resumo.encargosPendentes.length ? `${resumo.encargosPendentes.join(" e ")}: não confirmado` : undefined} />
            <Kpi rotulo="Total" valor={moeda(resumo.totalGeral)} destaque sub={resumo.itensSemPreco.length ? `${resumo.itensSemPreco.length} item(ns) sem preço fora do total` : undefined} />
            <Kpi rotulo="Potência" valor={`${num(resumo.potenciaModulosWp / 1000, 2)} kWp`} sub={`${num(resumo.potenciaInversoresKw, 2)} kW em inversores${resumo.potenciaModulosWp && resumo.totalEquipamentos ? ` · ${moeda(resumo.totalEquipamentos / resumo.potenciaModulosWp)}/Wp` : ""}`} />
          </div>
          {resumo.porFornecedor.length > 0 && (
            <>
              <h3>Por fornecedor</h3>
              <table className="tab compacta">
                <tbody>
                  {resumo.porFornecedor.map((f) => (
                    <tr key={f.fornecedor}>
                      <td>
                        <b>{f.fornecedor}</b> <small className="sub">consulta de {dataHora(f.consultaMaisAntiga)}</small>
                      </td>
                      <td>
                        {f.itens} item(ns){f.semPreco ? `, ${f.semPreco} sem preço` : ""}
                      </td>
                      <td className="num">{moeda(f.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3>Por categoria</h3>
            </>
          )}
          {resumo.porCategoria.length > 0 && (
            <table className="tab compacta">
              <tbody>
                {resumo.porCategoria.map((c) => (
                  <tr key={c.categoria}>
                    <td>{c.nome}</td>
                    <td>
                      {c.itens} item(ns){c.semPreco ? `, ${c.semPreco} sem preço` : ""}
                    </td>
                    <td className="num">{moeda(c.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3>Encargos (separados dos equipamentos)</h3>
          <label className="check">
            <input type="checkbox" disabled={bloqueado} checked={op.encargos.inclusoNoPreco} onChange={(e) => mexer({ ...op, encargos: { ...op.encargos, inclusoNoPreco: e.target.checked } }, e.target.checked ? "frete e impostos marcados como inclusos no preço" : "frete e impostos separados do preço")} /> Frete e impostos já estão incluídos nos preços dos itens
          </label>
          {!op.encargos.inclusoNoPreco && (
            <div className="g3">
              {(
                [
                  ["frete", "Frete"],
                  ["impostos", "Impostos (DIFAL, ST etc.)"],
                  ["outros", "Outros encargos"],
                ] as const
              ).map(([k, r]) => (
                <NumLivre
                  key={k}
                  rotulo={`${r}${op.encargos[k] === null ? " (não confirmado)" : ""}`}
                  unidade="R$"
                  valor={op.encargos[k] ?? undefined}
                  disabled={bloqueado}
                  aoSair={(v) => mexer({ ...op, encargos: { ...op.encargos, [k]: v === undefined ? null : v } }, `${r.toLowerCase()}: ${v === undefined ? "não confirmado" : moeda(v)}`)}
                />
              ))}
            </div>
          )}
        </>
      )}
      <h3>Compatibilidade</h3>
      <div className="g3">
        <NumLivre rotulo="Temperatura mínima do local" unidade="°C" valor={tMin} onChange={setTMin} />
      </div>
      {verif.length ? (
        <ul className="verif">
          {verif.map((v, i) => (
            <li key={i}>
              <Selo cor={cores[v.nivel]}>{rotNivel[v.nivel]}</Selo> <b>{v.tema}:</b> {v.texto}
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub">Adicione equipamentos para verificar.</p>
      )}
      <h3>Sugestões compatíveis</h3>
      <div className="g3">
        <NumLivre rotulo={`Potência alvo${proposta && alvo === undefined ? ` (proposta ${proposta.codigo})` : ""}`} unidade="kWp" valor={kwpAlvo} onChange={setAlvo} />
        <S
          rotulo="Tipo de sistema"
          valor={tipo}
          opcoes={[
            ["ongrid", "On Grid"],
            ["offgrid", "Off Grid"],
            ["hibrido", "Híbrido"],
          ]}
          onChange={setTipo}
        />
      </div>
      {kwpAlvo ? (
        sugestoes.length ? (
          <ul className="sugest">
            {sugestoes.map((s, i) => (
              <li key={i}>
                <span>
                  <b>
                    {s.nModulos} × {s.modulo.descricao}
                  </b>{" "}
                  + {s.nInversores} × {s.inversor.descricao}
                  <small className="sub">
                    {" "}
                    · {num(s.kwp, 2)} kWp · CC/CA {num(s.razao, 2)} · {s.custo === null ? "preço incompleto" : moeda(s.custo)}
                    {s.inversor.categoria !== "microinversor" && !s.stringsVerificadas && " · strings não verificadas (dados insuficientes)"}
                  </small>
                </span>
                {podeEscrever && (
                  <button className="link" onClick={() => usarSugestao(s)}>
                    Usar
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="sub">Nenhuma combinação de módulo e inversor do catálogo atende {num(kwpAlvo, 2)} kWp com razão CC/CA entre 0,80 e 1,35.</p>
        )
      ) : (
        <p className="sub">Informe a potência alvo ou aplique a opção a uma proposta.</p>
      )}
      {podeEscrever && (
        <>
          <h3>Usar na proposta</h3>
          <div className="g3">
            <S rotulo="Proposta" valor={aplicar} opcoes={[["", "Escolha…"], ...propostasVisiveis(st).map((p) => [p.id, `${p.codigo} · ${p.titulo}`] as [string, string])]} onChange={setAplicar} />
          </div>
          <p className="sub">Copia módulo, inversor e bateria (descrição, potência e custo) para a proposta e, no modelo por kit, usa o total desta opção como Valor do Kit.</p>
          <button disabled={!aplicar || verif.some((v) => v.nivel === "erro")} onClick={aplicarNaProposta}>
            Aplicar à proposta
          </button>
          {verif.some((v) => v.nivel === "erro") && <p className="sub">Corrija as incompatibilidades antes de aplicar.</p>}
        </>
      )}
      <h3>
        Atualização de preços{" "}
        {podeEscrever && (
          <button
            className="link"
            onClick={() => {
              const { opcao, mudancas } = atualizarPrecos(op, catalogo);
              if (opcao.linhas.every((l, i) => l.item === op.linhas[i].item)) return toast.ok("Nenhum item tem consulta mais recente no catálogo.");
              mexer(opcao, `preços atualizados pela consulta mais recente${mudancas.length ? `: ${mudancas.join("; ")}` : " (sem mudança de valor)"}`);
            }}
          >
            Atualizar pela última consulta
          </button>
        )}
      </h3>
      <button className="link" onClick={() => setVerHist(!verHist)}>
        {verHist ? "Ocultar" : "Ver"} histórico desta opção ({op.historico.length})
      </button>
      {verHist && <Historico eventos={[...op.historico].reverse()} />}
      {podeEscrever && (
        <div className="acoes">
          <button className="sec perigo" onClick={() => setApagar(true)}>
            Excluir opção
          </button>
        </div>
      )}
    </div>
  );
}

function useNomes(ids: string[]) {
  const chave = [...new Set(ids)].sort().join(",");
  const [nomes, setNomes] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivo = true;
    nomesUsuarios(chave ? chave.split(",") : []).then((n) => vivo && setNomes(n));
    return () => {
      vivo = false;
    };
  }, [chave]);
  return (id: string) => nomes[id] || (id === "local" ? "você (sem conta)" : "usuário");
}

function Historico({ eventos }: { eventos: { em: string; usuario: string; acao: string; detalhe?: string }[] }) {
  const nome = useNomes(eventos.map((e) => e.usuario));
  return (
    <ul className="hist">
      {eventos.map((e, i) => (
        <li key={i}>
          <small>
            {dataHora(e.em)} · {nome(e.usuario)}
          </small>{" "}
          {e.acao}
          {e.detalhe && <small className="sub"> · {e.detalhe}</small>}
        </li>
      ))}
    </ul>
  );
}

function CompararOpcoes({ opcoes }: { opcoes: OpcaoEquipamentos[] }) {
  const dados = opcoes.map((o) => {
    const r = resumirOrcamento(o.linhas, o.encargos);
    const v = verificarCompatibilidade(o.linhas);
    const mod = o.linhas.find((l) => l.item.categoria === "modulo")?.item;
    const inv = o.linhas.find((l) => /inversor/.test(l.item.categoria))?.item;
    return { o, r, erros: v.filter((x) => x.nivel === "erro").length, insuf: v.filter((x) => x.nivel === "insuficiente").length, mod, inv };
  });
  return (
    <div className="cartao">
      <h2>Comparar opções salvas</h2>
      <div className="scroll">
        <table className="tab comp">
          <thead>
            <tr>
              <th />
              {dados.map((d) => (
                <th key={d.o.id}>{d.o.nome}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Total", (d) => moeda(d.r.totalGeral)],
                ["Não confirmado", (d) => (d.r.totalNaoConfirmado ? moeda(d.r.totalNaoConfirmado) : "—")],
                ["Itens sem preço", (d) => d.r.itensSemPreco.length || "—"],
                ["Potência CC", (d) => `${num(d.r.potenciaModulosWp / 1000, 2)} kWp`],
                ["Potência CA", (d) => `${num(d.r.potenciaInversoresKw, 2)} kW`],
                ["R$/Wp", (d) => (d.r.potenciaModulosWp ? moeda(d.r.totalGeral / d.r.potenciaModulosWp) : "—")],
                ["Por fornecedor", (d) => d.r.porFornecedor.map((f) => `${f.fornecedor}: ${moeda(f.subtotal)}`).join(" · ") || "—"],
                ["Módulo", (d) => d.mod?.descricao ?? "—"],
                ["Inversor", (d) => d.inv?.descricao ?? "—"],
                ["Compatibilidade", (d) => (d.erros ? `${d.erros} incompatibilidade(s)` : d.insuf ? `${d.insuf} verificação(ões) sem dados` : "sem incompatibilidades")],
                ["Consulta mais antiga", (d) => dataHora(d.r.consultaMaisAntiga)],
              ] as [string, (d: (typeof dados)[number]) => React.ReactNode][]
            ).map(([r, f]) => (
              <tr key={r}>
                <th>{r}</th>
                {dados.map((d) => (
                  <td key={d.o.id}>{f(d)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Importacoes({ podeEscrever, toast }: { podeEscrever: boolean; toast: Toast }) {
  const cat = useCatalogo();
  const [apagar, setApagar] = useState<string | null>(null);
  const grupos = Object.values(
    Object.values(cat.lotes).reduce<Record<string, { grupo: string; fornecedor: string; origem: string; consultadoEm: string; importadoEm: string; usuario: string; n: number }>>((m, l) => {
      const g = (m[l.grupo] ??= { grupo: l.grupo, fornecedor: l.fornecedor, origem: l.origem, consultadoEm: l.consultadoEm, importadoEm: l.importadoEm, usuario: l.usuario, n: 0 });
      g.n += l.itens?.length ?? 0;
      return m;
    }, {}),
  ).sort((a, b) => b.consultadoEm.localeCompare(a.consultadoEm));
  const nome = useNomes(grupos.map((g) => g.usuario));
  if (!grupos.length) return null;
  return (
    <div className="cartao">
      {apagar && (
        <Confirmar
          texto="Excluir esta importação do catálogo? Orçamentos já montados mantêm a cópia dos itens."
          onNao={() => setApagar(null)}
          onSim={async () => {
            const g = apagar;
            setApagar(null);
            try {
              await excluirImportacao(g);
            } catch (e) {
              toast.erro(e);
            }
          }}
        />
      )}
      <h2>Consultas registradas</h2>
      <p className="sub">Para o mesmo SKU vale a consulta mais recente. Consultas antigas ficam para histórico.</p>
      <table className="tab stack">
        <thead>
          <tr>
            <th>Consulta</th>
            <th>Fornecedor</th>
            <th>Origem</th>
            <th>Itens</th>
            <th>Registrada por</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {grupos.map((g) => (
            <tr key={g.grupo}>
              <td>{dataHora(g.consultadoEm)}</td>
              <td>{g.fornecedor}</td>
              <td>{g.origem}</td>
              <td>{g.n}</td>
              <td>
                {nome(g.usuario)} <small className="sub">em {dataHora(g.importadoEm)}</small>
              </td>
              <td className="acoes-l">
                {podeEscrever && (
                  <button className="link" onClick={() => setApagar(g.grupo)}>
                    Excluir
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Auditoria() {
  const cat = useCatalogo();
  const [ver, setVer] = useState(false);
  return (
    <div className="cartao">
      <div className="cab-lista">
        <h2>Auditoria</h2>
        <button className="link" onClick={() => setVer(!ver)}>
          {ver ? "Ocultar" : `Ver registros (${cat.auditoria.length})`}
        </button>
      </div>
      <p className="sub">Registra quem consultou, importou e alterou orçamentos, com data e hora. Não registra senhas, tokens nem cookies.</p>
      {ver && <Historico eventos={cat.auditoria} />}
    </div>
  );
}
