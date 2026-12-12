import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { parametrosCustosVazios, custosKitVazios, custosKitDefinidos, type ParametrosCustos, type CustosKit } from "@/lib/engine/bom";
import { CamposKit, CamposIndiretos } from "./custos-ui";
import { PREMISSAS_PADRAO, CONFIG_COMERCIAL_PADRAO, SEGMENTO_NOME, UFS, type PremissasFinanceiras } from "@/lib/domain";
import { BASES_COMISSAO, calcularComissao, type BaseComissao, type RegraComissao } from "@/lib/engine/commissions";
import { calcularProposta, nomeTipoSistema, TIPOS_SISTEMA, type TipoSistema } from "@/lib/proposta";
import { useEstado, iniciar, salvar, excluir, salvarConfig, novoId, propostasVisiveis, propostaVisivel, type Tela, type Cliente, type Equipamento, type TipoEquip, type ConfigComercial, type ConfigEmpresa } from "./store";
import { STATUS, novaProposta, custosConfigurados } from "./negocio";
import { EditorProposta } from "./proposta";
import { PaginaCatalogo, AvisoRotina } from "./catalogo";
import { dadosExemplo } from "./exemplos";
import { PortaoAcesso, CartaoUsuario, GestaoUsuarios, iniciarAcesso } from "./acesso";
import { carregarMunicipios } from "./municipios";
import { grupos as gruposRef, refPorId, REFERENCIA, type ItemRef } from "./referencia";
import { N, T, S, Kpi, Aviso, Selo, moeda, num, pct, anos, dataBR, useToast, Confirmar } from "./ui";

type Rota = { pag: "painel" | "propostas" | "proposta" | "clientes" | "equipamentos" | "catalogo" | "comissoes" | "configuracoes"; id?: string };
function lerRota(): Rota {
  const h = location.hash.replace(/^#/, "");
  if (h.startsWith("proposta-")) return { pag: "proposta", id: h.slice(9) };
  if (["propostas", "clientes", "equipamentos", "catalogo", "comissoes", "configuracoes"].includes(h)) return { pag: h as Rota["pag"] };
  return { pag: "painel" };
}
const ir = (h: string) => {
  location.hash = h;
};

const NAV: [Rota["pag"], string][] = [
  ["painel", "Painel"],
  ["propostas", "Propostas"],
  ["clientes", "Clientes"],
  ["equipamentos", "Equipamentos"],
  ["catalogo", "Catálogo e orçamento"],
  ["comissoes", "Comissões"],
  ["configuracoes", "Configurações"],
];

function Logo() {
  return (
    <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
      <rect width="40" height="40" rx="9" fill="#E0662B" />
      <path d="M23 6 11 22h8l-3 12 13-17h-8z" fill="#fff" />
    </svg>
  );
}

function App() {
  const [rota, setRota] = useState(lerRota);
  const st = useEstado();
  useEffect(() => {
    const f = () => {
      setRota(lerRota());
      document.querySelector("main")?.scrollTo(0, 0);
    };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const atual = rota.pag === "proposta" ? "propostas" : rota.pag;
  // Restrições por usuário: tela não liberada ou proposta de outro vendedor.
  const prop = rota.pag === "proposta" && rota.id ? st.propostas[rota.id] : undefined;
  const bloqueada = (atual !== "painel" && !st.perm.telas.includes(atual as Tela)) || (!!prop && !propostaVisivel(prop, st.perm));
  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <Logo />
          <div>
            <b>3L Amazon</b>
            <span>Solar Intelligence</span>
          </div>
        </div>
        <nav className="scroll">
          {NAV.filter(([k]) => k === "painel" || st.perm.telas.includes(k as Tela)).map(([k, t]) => (
            <a key={k} href={`#${k}`} className={atual === k ? "on" : ""} aria-current={atual === k ? "page" : undefined}>
              {t}
            </a>
          ))}
        </nav>
        <CartaoUsuario />
        <p className="rodape-lat">{st.status === "ok" ? "Dados salvos no Claude" : st.status === "local" ? "Modo local (não salva)" : st.status === "erro" ? "Erro ao ler dados" : "Conectando…"}</p>
      </aside>
      <main>
        {st.aviso && <Aviso tipo={st.status === "erro" ? "erro" : "alerta"}>{st.aviso}</Aviso>}
        {bloqueada ? (
          <SemAcesso />
        ) : (
          <>
        {rota.pag === "painel" && <Painel />}
        {rota.pag === "propostas" && <Propostas />}
        {rota.pag === "proposta" && rota.id && <EditorProposta key={rota.id} id={rota.id} voltar={() => ir("propostas")} />}
        {rota.pag === "clientes" && <Clientes />}
        {rota.pag === "equipamentos" && <Equipamentos />}
        {rota.pag === "catalogo" && <PaginaCatalogo />}
        {rota.pag === "comissoes" && <Comissoes />}
        {rota.pag === "configuracoes" && <Configuracoes />}
          </>
        )}
      </main>
    </div>
  );
}

function SemAcesso() {
  return (
    <section className="pagina">
      <h1>Sem acesso</h1>
      <Aviso tipo="alerta">O seu usuário não tem permissão para abrir esta tela ou esta proposta. Peça ao administrador para liberar em Configurações → Usuários e senhas.</Aviso>
      <p>
        <a href="#painel">Voltar ao Painel</a>
      </p>
    </section>
  );
}

function Painel() {
  const st = useEstado();
  const props = propostasVisiveis(st).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  const ativas = props.filter((p) => p.statusComercial !== "perdida");
  const aprovadas = props.filter((p) => p.statusComercial === "aprovada");
  const carteira = ativas.filter((p) => p.statusComercial !== "aprovada").reduce((a, p) => a + (p.resumo.preco ?? 0), 0);
  const vendido = aprovadas.reduce((a, p) => a + (p.resumo.preco ?? 0), 0);
  const kwp = ativas.reduce((a, p) => a + p.resumo.kwp, 0);
  const porStatus = Object.entries(STATUS).map(([k, s]) => ({ k, s, n: props.filter((p) => p.statusComercial === k).length, v: props.filter((p) => p.statusComercial === k).reduce((a, p) => a + (p.resumo.preco ?? 0), 0) }));
  const maxV = Math.max(1, ...porStatus.map((x) => x.v));
  const vazio = st.status !== "carregando" && !props.length && !Object.keys(st.clientes).length;
  return (
    <section className="pagina">
      <AvisoRotina />
      <div className="faixa">
        <div className="faixa-txt">
          <h1>{props.length ? `${num(kwp, 1)} kWp em propostas ativas` : "Bem-vindo à plataforma solar"}</h1>
          <p>
            {props.length
              ? `${ativas.length} ${ativas.length === 1 ? "proposta ativa" : "propostas ativas"}, ${aprovadas.length} ${aprovadas.length === 1 ? "venda aprovada" : "vendas aprovadas"} e ${moeda(carteira)} em propostas abertas.`
              : "Dimensione, precifique e gere propostas de sistemas fotovoltaicos On Grid e Off Grid."}
          </p>
          <div className="acoes">
            <a className="botao" href="#propostas">
              Nova proposta
            </a>
            <a className="botao sec claro" href="#clientes">
              Cadastrar cliente
            </a>
          </div>
        </div>
        <div className="faixa-graf" aria-label="Valor das propostas por status">
          {porStatus.map((x) => (
            <div key={x.k} className="fg-linha">
              <span>{x.k === "aguardando_aprovacao" ? "Aprovação de margem" : x.s.nome}</span>
              <div className="fg-barra">
                <i className={x.s.cor} style={{ width: `${(x.v / maxV) * 100}%` }} />
              </div>
              <b>
                {x.n} · {moeda(x.v)}
              </b>
            </div>
          ))}
        </div>
      </div>
      {vazio && (
        <Aviso>
          Nenhum dado ainda. Comece em <a href="#configuracoes">Configurações</a> definindo os custos de instalação, ou carregue os dados de exemplo (fictícios) para conhecer a plataforma.
        </Aviso>
      )}
      {st.status !== "carregando" && !custosConfigurados() && st.verCustos && (
        <Aviso tipo="alerta">
          Custos de instalação não definidos: novas propostas ficarão com pendência até você cadastrá-los em <a href="#custos-instalacao" onClick={(e) => { e.preventDefault(); ir("configuracoes"); }}>Configurações</a>.
        </Aviso>
      )}
      {st.custos?.origem === "demonstracao" && st.verCustos && <Aviso tipo="alerta">Os custos de instalação atuais são valores de exemplo (fictícios). Substitua pelos seus em Configurações.</Aviso>}
      <div className="kpis">
        <Kpi rotulo="Vendas aprovadas" valor={moeda(vendido)} sub={`${aprovadas.length} ${aprovadas.length === 1 ? "contrato" : "contratos"}`} destaque />
        <Kpi rotulo="Propostas em aberto" valor={moeda(carteira)} />
        <Kpi rotulo="Potência vendida" valor={`${num(aprovadas.reduce((a, p) => a + p.resumo.kwp, 0), 1)} kWp`} />
        <Kpi rotulo="Clientes" valor={Object.keys(st.clientes).length} />
        <Kpi rotulo="Propostas com pendência" valor={props.filter((p) => p.resumo.pendencias > 0).length} />
      </div>
      <h2>Atualizadas recentemente</h2>
      <ListaPropostas lista={props.slice(0, 6)} />
    </section>
  );
}

function ListaPropostas({ lista }: { lista: ReturnType<typeof Object.values<import("./store").Proposta>> }) {
  const st = useEstado();
  if (!lista.length) return <p className="sub">Nenhuma proposta.</p>;
  return (
    <div className="scroll">
      <table className="tab stack linhas-click">
        <thead>
          <tr>
            <th>Código</th>
            <th>Cliente</th>
            <th>Tipo</th>
            <th>Potência</th>
            <th>Preço</th>
            <th>Payback</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id} onClick={() => ir(`proposta-${p.id}`)}>
              <td>
                <a href={`#proposta-${p.id}`}>{p.codigo}</a>
                {p.resumo.pendencias > 0 && <Selo cor="laranja">{p.resumo.pendencias} pend.</Selo>}
              </td>
              <td>
                {st.clientes[p.clienteId]?.nome ?? "—"}
                {p.ficticio && !/fict[ií]cio/i.test(st.clientes[p.clienteId]?.nome ?? "") && <small className="fict"> fictício</small>}
              </td>
              <td>{nomeTipoSistema(p.estado.tipo)}</td>
              <td>{num(p.resumo.kwp)} kWp</td>
              <td>{moeda(p.resumo.preco)}</td>
              <td>{p.resumo.payback != null ? anos(p.resumo.payback) : "—"}</td>
              <td>
                <Selo cor={STATUS[p.statusComercial]?.cor ?? "cinza"}>{STATUS[p.statusComercial]?.nome ?? p.statusComercial}</Selo>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Propostas() {
  const st = useEstado();
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [cli, setCli] = useState("");
  const [tipo, setTipo] = useState<TipoSistema>("on_grid");
  const [criando, setCriando] = useState(false);
  const toast = useToast();
  const clientes = Object.values(st.clientes).sort((a, b) => a.nome.localeCompare(b.nome));
  const lista = propostasVisiveis(st)
    .filter((p) => !status || p.statusComercial === status)
    .filter((p) => {
      const q = busca.trim().toLowerCase();
      return !q || p.codigo.toLowerCase().includes(q) || (st.clientes[p.clienteId]?.nome ?? "").toLowerCase().includes(q) || p.titulo.toLowerCase().includes(q);
    })
    .sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  async function criar() {
    if (!cli) return toast.erro("Escolha o cliente.");
    setCriando(true);
    try {
      const p = { ...novaProposta(cli, tipo), ...(st.perm.login ? { criadoPor: st.perm.login, responsavel: st.perm.login } : {}) };
      await salvar("propostas", p);
      ir(`proposta-${p.id}`);
    } catch (e) {
      toast.erro(e);
    } finally {
      setCriando(false);
    }
  }
  return (
    <section className="pagina">
      {toast.el}
      <h1>Propostas</h1>
      {st.podeEscrever && (
        <div className="cartao nova">
          <h2>Nova proposta</h2>
          {clientes.length ? (
            <div className="linha-form">
              <S rotulo="Cliente" valor={cli} opcoes={[["", "Selecione…"], ...clientes.map((c) => [c.id, c.nome] as [string, string])]} onChange={setCli} />
              <S
                rotulo="Tipo de sistema"
                valor={tipo}
                opcoes={(Object.entries(TIPOS_SISTEMA) as [TipoSistema, { descricao: string }][]).map(([k, v]) => [k, v.descricao] as [TipoSistema, string])}
                onChange={setTipo}
              />
              <button onClick={criar} disabled={criando}>
                {criando ? "Criando…" : "Criar e dimensionar"}
              </button>
            </div>
          ) : (
            <p className="sub">
              Cadastre um <a href="#clientes">cliente</a> primeiro.
            </p>
          )}
        </div>
      )}
      <div className="filtros">
        <label className="campo">
          <span>Buscar</span>
          <input type="search" value={busca} placeholder="Código, cliente ou título" onChange={(e) => setBusca(e.target.value)} />
        </label>
        <S rotulo="Status" valor={status} opcoes={[["", "Todos"], ...Object.entries(STATUS).map(([k, v]) => [k, v.nome] as [string, string])]} onChange={setStatus} />
      </div>
      <ListaPropostas lista={lista} />
    </section>
  );
}

const CLIENTE_NOVO = (): Cliente => ({ id: novoId(), nome: "", tipoPessoa: "PF", uf: "AM", segmento: "residencial", criadoEm: new Date().toISOString() });

function Clientes() {
  const st = useEstado();
  const [edit, setEdit] = useState<Cliente | null>(null);
  const [apagar, setApagar] = useState<Cliente | null>(null);
  const [busca, setBusca] = useState("");
  const toast = useToast();
  const lista = Object.values(st.clientes)
    .filter((c) => !busca || `${c.nome} ${c.documento ?? ""} ${c.cidade ?? ""}`.toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const nProps = (id: string) => Object.values(st.propostas).filter((p) => p.clienteId === id).length;
  async function gravar() {
    if (!edit) return;
    if (!edit.nome.trim()) return toast.erro("Informe o nome do cliente.");
    if (edit.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(edit.email)) return toast.erro("E-mail inválido.");
    try {
      await salvar("clientes", { ...edit, nome: edit.nome.trim() });
      setEdit(null);
      toast.ok("Cliente salvo.");
    } catch (e) {
      toast.erro(e);
    }
  }
  return (
    <section className="pagina">
      {toast.el}
      {apagar && (
        <Confirmar
          texto={`Excluir ${apagar.nome}?`}
          onNao={() => setApagar(null)}
          onSim={async () => {
            try {
              await excluir("clientes", apagar.id);
            } catch (e) {
              toast.erro(e);
            }
            setApagar(null);
          }}
        />
      )}
      <div className="cab-lista">
        <h1>Clientes</h1>
        {st.podeEscrever && !edit && <button onClick={() => setEdit(CLIENTE_NOVO())}>Novo cliente</button>}
      </div>
      {edit && (
        <div className="cartao">
          <h2>{st.clientes[edit.id] ? "Editar cliente" : "Novo cliente"}</h2>
          <div className="g3">
            <T rotulo="Nome ou razão social" valor={edit.nome} onChange={(v) => setEdit({ ...edit, nome: v })} />
            <S
              rotulo="Pessoa"
              valor={edit.tipoPessoa}
              opcoes={[
                ["PF", "Física"],
                ["PJ", "Jurídica"],
              ]}
              onChange={(v) => setEdit({ ...edit, tipoPessoa: v })}
            />
            <T rotulo={edit.tipoPessoa === "PF" ? "CPF" : "CNPJ"} valor={edit.documento} onChange={(v) => setEdit({ ...edit, documento: v })} />
            <T rotulo="Telefone" valor={edit.telefone} onChange={(v) => setEdit({ ...edit, telefone: v })} />
            <T rotulo="E-mail" valor={edit.email} onChange={(v) => setEdit({ ...edit, email: v })} />
            <T rotulo="Cidade" valor={edit.cidade} onChange={(v) => setEdit({ ...edit, cidade: v })} />
            <S rotulo="UF" valor={edit.uf ?? ""} opcoes={[["", "—"], ...UFS.map((u) => [u, u] as [string, string])]} onChange={(v) => setEdit({ ...edit, uf: v })} />
            <S rotulo="Segmento" valor={edit.segmento ?? ""} opcoes={Object.entries(SEGMENTO_NOME) as [string, string][]} onChange={(v) => setEdit({ ...edit, segmento: v })} />
          </div>
          <T rotulo="Observações" longo valor={edit.observacoes} onChange={(v) => setEdit({ ...edit, observacoes: v })} />
          <div className="acoes">
            <button className="sec" onClick={() => setEdit(null)}>
              Cancelar
            </button>
            <button onClick={gravar}>Salvar cliente</button>
          </div>
        </div>
      )}
      <label className="campo busca">
        <span>Buscar</span>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, documento ou cidade" />
      </label>
      {lista.length ? (
        <div className="scroll">
          <table className="tab stack">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Documento</th>
                <th>Cidade</th>
                <th>Segmento</th>
                <th>Propostas</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.nome}
                    {c.ficticio && !/fict[ií]cio/i.test(c.nome) && <small className="fict"> fictício</small>}
                  </td>
                  <td>{c.documento || "—"}</td>
                  <td>{[c.cidade, c.uf].filter(Boolean).join(" / ") || "—"}</td>
                  <td>{SEGMENTO_NOME[c.segmento ?? ""] ?? "—"}</td>
                  <td>{nProps(c.id)}</td>
                  <td className="acoes-l">
                    {st.podeEscrever && (
                      <>
                        <button className="link" onClick={() => setEdit(structuredClone(c))}>
                          Editar
                        </button>
                        {st.perm.excluir && (
                          <button className="link" disabled={nProps(c.id) > 0} title={nProps(c.id) ? "Cliente com propostas não pode ser excluído" : undefined} onClick={() => setApagar(c)}>
                            Excluir
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sub">Nenhum cliente {busca ? "encontrado" : "cadastrado"}.</p>
      )}
    </section>
  );
}

const TIPOS_EQ: [TipoEquip, string][] = [
  ["modulo", "Módulo fotovoltaico"],
  ["inversor", "Inversor On Grid"],
  ["inversor_offgrid", "Inversor Off Grid"],
  ["bateria", "Bateria"],
];

function Equipamentos() {
  const st = useEstado();
  const [edit, setEdit] = useState<Equipamento | null>(null);
  const [apagar, setApagar] = useState<Equipamento | null>(null);
  const [filtro, setFiltro] = useState<TipoEquip | "">("");
  const toast = useToast();
  const lista = Object.values(st.equipamentos)
    .filter((q) => !filtro || q.tipo === filtro)
    .sort((a, b) => a.tipo.localeCompare(b.tipo) || `${a.fabricante}${a.modelo}`.localeCompare(`${b.fabricante}${b.modelo}`));
  async function gravar() {
    if (!edit) return;
    const q = edit;
    const faltas: string[] = [];
    if (!q.fabricante.trim() || !q.modelo.trim()) faltas.push("fabricante e modelo");
    if (q.tipo === "modulo" && !(q.potenciaWp! > 0 && q.areaM2! > 0)) faltas.push("potência (Wp) e área (m²)");
    if ((q.tipo === "inversor" || q.tipo === "inversor_offgrid") && !(q.potenciaKw! > 0)) faltas.push("potência (kW)");
    if (q.tipo === "bateria" && !(q.capacidadeKwh! > 0 && q.tensaoV! > 0)) faltas.push("capacidade (kWh) e tensão (V)");
    if (st.verCustos && !(q.custo >= 0)) faltas.push("custo");
    if (faltas.length) return toast.erro(`Informe ${faltas.join(", ")}.`);
    try {
      await salvar("equipamentos", { ...q, fabricante: q.fabricante.trim(), modelo: q.modelo.trim() });
      setEdit(null);
      toast.ok("Equipamento salvo.");
    } catch (e) {
      toast.erro(e);
    }
  }
  const spec = (q: Equipamento) =>
    q.tipo === "modulo" ? `${num(q.potenciaWp, 0)} Wp · ${num(q.areaM2)} m²` : q.tipo === "bateria" ? `${num(q.capacidadeKwh, 1)} kWh · ${num(q.tensaoV, 1)} V` : `${num(q.potenciaKw, 1)} kW`;
  return (
    <section className="pagina">
      {toast.el}
      {apagar && (
        <Confirmar
          texto={`Excluir ${apagar.fabricante} ${apagar.modelo}? Propostas existentes mantêm os dados copiados.`}
          onNao={() => setApagar(null)}
          onSim={async () => {
            try {
              await excluir("equipamentos", apagar.id);
            } catch (e) {
              toast.erro(e);
            }
            setApagar(null);
          }}
        />
      )}
      <div className="cab-lista">
        <h1>Banco de equipamentos</h1>
        {st.podeEscrever && !edit && <button onClick={() => setEdit({ id: novoId(), tipo: "modulo", fabricante: "", modelo: "", custo: 0, criadoEm: new Date().toISOString() })}>Novo equipamento</button>}
      </div>
      <p className="sub">Preços são de custo (fornecedor) e ficam visíveis só para quem tem acesso a custos. Equipamentos podem também ser digitados direto na proposta.</p>
      {edit && (
        <div className="cartao">
          <h2>{st.equipamentos[edit.id] ? "Editar equipamento" : "Novo equipamento"}</h2>
          <div className="g3">
            <S rotulo="Tipo" valor={edit.tipo} opcoes={TIPOS_EQ} onChange={(v) => setEdit({ ...edit, tipo: v })} />
            <label className="campo">
              <span>Preencher pela referência (opcional)</span>
              <select
                value=""
                onChange={(ev) => {
                  const r = refPorId(ev.target.value);
                  if (r) setEdit({ ...edit, potenciaWp: r.potenciaWp, areaM2: r.areaM2, potenciaKw: r.potenciaKw, capacidadeKwh: r.capacidadeKwh, tensaoV: r.tensaoV, modelo: edit.modelo || r.descricao });
                }}
              >
                <option value="">Escolha uma potência…</option>
                {gruposRef(edit.tipo).map(([g, itens]) => (
                  <optgroup key={g} label={g}>
                    {itens.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.descricao}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <T rotulo="Fabricante" valor={edit.fabricante} onChange={(v) => setEdit({ ...edit, fabricante: v })} />
            <T rotulo="Modelo" valor={edit.modelo} onChange={(v) => setEdit({ ...edit, modelo: v })} />
            {edit.tipo === "modulo" && (
              <>
                <N rotulo="Potência" unidade="Wp" valor={edit.potenciaWp} min={0} onChange={(v) => setEdit({ ...edit, potenciaWp: v })} />
                <N rotulo="Área" unidade="m²" valor={edit.areaM2} min={0} onChange={(v) => setEdit({ ...edit, areaM2: v })} />
              </>
            )}
            {(edit.tipo === "inversor" || edit.tipo === "inversor_offgrid") && <N rotulo="Potência nominal" unidade="kW" valor={edit.potenciaKw} min={0} onChange={(v) => setEdit({ ...edit, potenciaKw: v })} />}
            {edit.tipo === "bateria" && (
              <>
                <N rotulo="Capacidade" unidade="kWh" valor={edit.capacidadeKwh} min={0} onChange={(v) => setEdit({ ...edit, capacidadeKwh: v })} />
                <N rotulo="Tensão" unidade="V" valor={edit.tensaoV} min={0} onChange={(v) => setEdit({ ...edit, tensaoV: v })} />
              </>
            )}
            <N rotulo="Garantia" unidade="anos" valor={edit.garantiaAnos} min={0} onChange={(v) => setEdit({ ...edit, garantiaAnos: v })} />
            <T rotulo="Fornecedor" valor={edit.fornecedor} onChange={(v) => setEdit({ ...edit, fornecedor: v })} />
            {st.verCustos && <N rotulo="Custo unitário" unidade="R$" valor={edit.custo} min={0} onChange={(v) => setEdit({ ...edit, custo: v })} />}
          </div>
          <div className="acoes">
            <button className="sec" onClick={() => setEdit(null)}>
              Cancelar
            </button>
            <button onClick={gravar}>Salvar equipamento</button>
          </div>
        </div>
      )}
      <div className="filtros">
        <S rotulo="Tipo" valor={filtro} opcoes={[["", "Todos"], ...TIPOS_EQ]} onChange={setFiltro} />
      </div>
      {lista.length ? (
        <div className="scroll">
          <table className="tab stack">
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Equipamento</th>
                <th>Especificação</th>
                <th>Garantia</th>
                {st.verCustos && <th>Custo</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((q) => (
                <tr key={q.id}>
                  <td>{TIPOS_EQ.find((x) => x[0] === q.tipo)?.[1]}</td>
                  <td>
                    {q.fabricante} {q.modelo}
                    {q.ficticio && <small className="fict"> fictício</small>}
                    {q.refId && !(q.custo > 0) && st.verCustos && <small className="fict"> informe o custo</small>}
                  </td>
                  <td>{spec(q)}</td>
                  <td>{q.garantiaAnos ? `${q.garantiaAnos} anos` : "—"}</td>
                  {st.verCustos && <td>{moeda(q.custo)}</td>}
                  <td className="acoes-l">
                    {st.podeEscrever && (
                      <>
                        <button className="link" onClick={() => setEdit(structuredClone(q))}>
                          Editar
                        </button>
                        {st.perm.excluir && (
                          <button className="link" onClick={() => setApagar(q)}>
                            Excluir
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sub">Nenhum equipamento cadastrado{filtro ? " deste tipo" : ""}.</p>
      )}
      <Catalogo
        filtro={filtro}
        podeEscrever={st.podeEscrever}
        jaNoBanco={new Set(Object.values(st.equipamentos).map((q) => q.refId).filter(Boolean) as string[])}
        onUsar={(r) => {
          setEdit(deReferencia(r, ""));
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onAdicionarTodos={async (itens) => {
          let n = 0;
          try {
            for (const r of itens) {
              await salvar("equipamentos", deReferencia(r, "Genérico"));
              n++;
            }
            toast.ok(`${n} ${n === 1 ? "item adicionado" : "itens adicionados"} ao banco. Informe fabricante e custo em Editar.`);
          } catch (e) {
            toast.erro(e);
          }
        }}
      />
    </section>
  );
}

function deReferencia(r: ItemRef, fabricante: string): Equipamento {
  return {
    id: novoId(),
    tipo: r.tipo,
    fabricante,
    modelo: r.descricao,
    potenciaWp: r.potenciaWp,
    areaM2: r.areaM2,
    potenciaKw: r.potenciaKw,
    capacidadeKwh: r.capacidadeKwh,
    tensaoV: r.tensaoV,
    custo: 0,
    refId: r.id,
    criadoEm: new Date().toISOString(),
  };
}

function Catalogo({ filtro, podeEscrever, jaNoBanco, onUsar, onAdicionarTodos }: { filtro: TipoEquip | ""; podeEscrever: boolean; jaNoBanco: Set<string>; onUsar: (r: ItemRef) => void; onAdicionarTodos: (itens: ItemRef[]) => Promise<void> }) {
  const [ocupado, setOcupado] = useState("");
  const tipos = TIPOS_EQ.filter(([t]) => !filtro || t === filtro);
  const total = REFERENCIA.filter((r) => !filtro || r.tipo === filtro).length;
  const spec = (r: ItemRef) => (r.tipo === "modulo" ? `${num(r.areaM2)} m²` : "");
  return (
    <div className="cartao catalogo">
      <h2>Catálogo de referência</h2>
      <p className="sub">
        {total} opções por potência, sem marca e sem preço. Use “Adicionar” para cadastrar um item no seu banco (você completa fabricante, modelo e custo) ou adicione um grupo inteiro de uma vez.
      </p>
      {tipos.map(([t, nome]) => (
        <div key={t} className="cat-tipo">
          <h3>{nome}</h3>
          {gruposRef(t).map(([g, itens]) => {
            const faltam = itens.filter((r) => !jaNoBanco.has(r.id));
            return (
              <details key={g}>
                <summary>
                  {g} <small>({itens.length})</small>
                </summary>
                {podeEscrever && faltam.length > 0 && (
                  <button
                    className="sec peq"
                    disabled={!!ocupado}
                    onClick={async () => {
                      setOcupado(g);
                      await onAdicionarTodos(faltam);
                      setOcupado("");
                    }}
                  >
                    {ocupado === g ? "Adicionando…" : `Adicionar os ${faltam.length} ao banco`}
                  </button>
                )}
                <ul className="cat-itens">
                  {itens.map((r) => (
                    <li key={r.id}>
                      <span>
                        {r.descricao}
                        {spec(r) && <small> · {spec(r)}</small>}
                      </span>
                      {jaNoBanco.has(r.id) ? (
                        <small className="ok">no banco</small>
                      ) : (
                        podeEscrever && (
                          <button className="link" onClick={() => onUsar(r)}>
                            Adicionar
                          </button>
                        )
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Comissoes() {
  const st = useEstado();
  const linhas = useMemo(() => {
    const out: { cod: string; id: string; cliente: string; regra: string; base: number; pct: number | null; valor: number; preco: number }[] = [];
    for (const p of propostasVisiveis(st).filter((x) => x.statusComercial === "aprovada")) {
      const r = calcularProposta(p.estado);
      if (!r.precificacao) continue;
      for (const regra of (st.comercial ?? CONFIG_COMERCIAL_PADRAO).regrasComissao) {
        const c = calcularComissao(regra, r.precificacao.dre, p.estado.comercial.parcelaServicos);
        out.push({ cod: p.codigo, id: p.id, cliente: st.clientes[p.clienteId]?.nome ?? "—", regra: regra.nome, base: c.base, pct: c.percentualAplicado, valor: c.valor, preco: r.precificacao.precoFinal });
      }
    }
    return out;
  }, [st.propostas, st.comercial, st.clientes, st.perm]);
  if (!st.verCustos)
    return (
      <section className="pagina">
        <h1>Comissões</h1>
        <Aviso>Comissões são visíveis só para quem tem acesso a custos (usuário Administrador que também é dono ou editor no Claude).</Aviso>
      </section>
    );
  const total = linhas.reduce((a, l) => a + l.valor, 0);
  return (
    <section className="pagina">
      <h1>Comissões das vendas aprovadas</h1>
      <div className="kpis">
        <Kpi rotulo="Comissão total prevista" valor={moeda(total)} destaque />
        <Kpi rotulo="Vendas aprovadas" valor={new Set(linhas.map((l) => l.id)).size} />
      </div>
      <p className="sub">Calculadas pelas regras em Configurações sobre a DRE de cada venda. A liberação e o pagamento são controlados fora desta versão.</p>
      {linhas.length ? (
        <div className="scroll">
          <table className="tab stack">
            <thead>
              <tr>
                <th>Proposta</th>
                <th>Cliente</th>
                <th>Preço</th>
                <th>Regra</th>
                <th>Base</th>
                <th>%</th>
                <th>Comissão</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={i}>
                  <td>
                    <a href={`#proposta-${l.id}`}>{l.cod}</a>
                  </td>
                  <td>{l.cliente}</td>
                  <td>{moeda(l.preco)}</td>
                  <td>{l.regra}</td>
                  <td>{moeda(l.base)}</td>
                  <td>{pct(l.pct)}</td>
                  <td>
                    <b>{moeda(l.valor)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sub">Nenhuma venda aprovada ainda.</p>
      )}
    </section>
  );
}

function Configuracoes() {
  const st = useEstado();
  const toast = useToast();
  const [custos, setCustos] = useState<ParametrosCustos>(() => ({ ...parametrosCustosVazios(), ...(st.custos?.valores ?? {}) }));
  const [kit, setKit] = useState<CustosKit>(() => structuredClone(st.custos?.kit ?? custosKitVazios()));
  const [com, setCom] = useState<ConfigComercial>(() => structuredClone(st.comercial ?? CONFIG_COMERCIAL_PADRAO));
  const [prem, setPrem] = useState<PremissasFinanceiras>(() => ({ ...PREMISSAS_PADRAO, ...(st.premissas ?? {}) }));
  const [emp, setEmp] = useState<ConfigEmpresa>(() => ({ nome: "3L Amazon", cnpj: "", telefone: "", email: "", cidade: "Manaus/AM", ...(st.empresa ?? {}) }));
  const [conf, setConf] = useState<"" | "carregar" | "limpar">("");
  const [ocupado, setOcupado] = useState(false);
  const carregado = st.status === "ok" || st.status === "local";
  // Atualiza os formulários quando os dados chegam do armazenamento.
  const sinal = JSON.stringify([st.custos, st.comercial, st.premissas, st.empresa]);
  const [sinalVisto, setSinalVisto] = useState(sinal);
  if (sinal !== sinalVisto) {
    setSinalVisto(sinal);
    setCustos({ ...parametrosCustosVazios(), ...(st.custos?.valores ?? {}) });
    setKit(structuredClone(st.custos?.kit ?? custosKitVazios()));
    setCom(structuredClone(st.comercial ?? CONFIG_COMERCIAL_PADRAO));
    setPrem({ ...PREMISSAS_PADRAO, ...(st.premissas ?? {}) });
    setEmp({ nome: "3L Amazon", cnpj: "", telefone: "", email: "", cidade: "Manaus/AM", ...(st.empresa ?? {}) });
  }
  const ro = !st.podeEscrever || !carregado;
  const g = async (f: () => Promise<void>, msg: string) => {
    try {
      await f();
      toast.ok(msg);
    } catch (e) {
      toast.erro(e);
    }
  };
  const ficticios = [...Object.values(st.propostas), ...Object.values(st.clientes), ...Object.values(st.equipamentos)].filter((x) => x.ficticio);

  async function carregarExemplos() {
    setOcupado(true);
    try {
      const d = dadosExemplo();
      for (const q of d.equipamentos) await salvar("equipamentos", q);
      for (const c of d.clientes) await salvar("clientes", c);
      for (const p of d.propostas) await salvar("propostas", p);
      if (!st.custos) await salvarConfig("custos", d.custos);
      toast.ok("Dados de exemplo (fictícios) carregados.");
    } catch (e) {
      toast.erro(e);
    } finally {
      setOcupado(false);
      setConf("");
    }
  }
  async function limparExemplos() {
    setOcupado(true);
    try {
      for (const p of Object.values(st.propostas).filter((x) => x.ficticio)) await excluir("propostas", p.id);
      for (const c of Object.values(st.clientes).filter((x) => x.ficticio)) await excluir("clientes", c.id);
      for (const q of Object.values(st.equipamentos).filter((x) => x.ficticio)) await excluir("equipamentos", q.id);
      toast.ok("Dados de exemplo excluídos.");
    } catch (e) {
      toast.erro(e);
    } finally {
      setOcupado(false);
      setConf("");
    }
  }

  if (!st.verCustos)
    return (
      <section className="pagina">
        <h1>Configurações</h1>
        <Aviso>As configurações de custos, margens e premissas são restritas ao dono e aos editores da plataforma.</Aviso>
      </section>
    );

  return (
    <section className="pagina">
      {toast.el}
      {conf === "carregar" && <Confirmar texto="Carregar 3 clientes, 7 equipamentos e 3 propostas de exemplo, todos marcados como fictícios?" onNao={() => setConf("")} onSim={carregarExemplos} />}
      {conf === "limpar" && <Confirmar texto={`Excluir os ${ficticios.length} registros de exemplo (fictícios)? Seus dados reais não são afetados.`} onNao={() => setConf("")} onSim={limparExemplos} />}
      <h1>Configurações</h1>
      {!carregado && <Aviso>Aguardando os dados salvos para liberar a edição…</Aviso>}

      <div className="cartao" id="custos-instalacao">
        <h2>Custos de instalação</h2>
        <p className="sub">
          Premissas da sua empresa, copiadas para cada nova proposta. Sem elas, a proposta fica com pendência.
          {st.custos?.origem === "demonstracao" && <b> Os valores atuais são de exemplo (fictícios).</b>}
        </p>
        <h3>Custos do projeto</h3>
        <p className="sub">Padrão para novas propostas; em cada proposta você ajusta os valores reais (ex.: o valor do kit cotado). Use “Por kWp” para estimar pela potência.</p>
        <CamposKit kit={kit} onChange={setKit} disabled={ro} />
        <h3>Indiretos</h3>
        <CamposIndiretos p={custos} onChange={setCustos} disabled={ro} />
        <div className="acoes">
          <button disabled={ro || !custosKitDefinidos(kit)} onClick={() => g(() => salvarConfig("custos", { valores: custos, kit, origem: "usuario", atualizadoEm: new Date().toISOString() }), "Custos salvos. Valem para novas propostas.")}>
            Salvar custos de instalação
          </button>
        </div>
      </div>

      <div className="cartao">
        <h2>Política comercial</h2>
        <div className="g3">
          <N rotulo="Margem líquida desejada" unidade="%" escala={100} valor={com.margemDesejada} min={0} max={80} disabled={ro} onChange={(v) => setCom({ ...com, margemDesejada: v })} />
          <N rotulo="Margem mínima (diretoria)" unidade="%" escala={100} valor={com.margemMinima} min={0} max={80} disabled={ro} onChange={(v) => setCom({ ...com, margemMinima: v })} />
          <N rotulo="Contingência" unidade="% do custo direto" escala={100} valor={com.contingencia} min={0} max={50} disabled={ro} onChange={(v) => setCom({ ...com, contingencia: v })} />
          <N rotulo="Parcela de serviços no preço" unidade="%" escala={100} valor={com.parcelaServicos} min={0} max={100} disabled={ro} onChange={(v) => setCom({ ...com, parcelaServicos: v })} />
        </div>
        <h3>Tributos e percentuais sobre a venda</h3>
        <div className="scroll">
          <table className="tab">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>Alíquota (%)</th>
                <th>Base</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {com.percentuais.map((p, i) => {
                const up = (x: Partial<typeof p>) => setCom({ ...com, percentuais: com.percentuais.map((q, j) => (j === i ? { ...q, ...x } : q)) });
                return (
                  <tr key={i}>
                    <td>
                      <input value={p.nome} aria-label="Nome" disabled={ro} onChange={(e) => up({ nome: e.target.value })} />
                    </td>
                    <td>
                      <select value={p.tipo} aria-label="Tipo" disabled={ro} onChange={(e) => up({ tipo: e.target.value as typeof p.tipo })}>
                        <option value="tributo">Tributo</option>
                        <option value="comissao">Comissão</option>
                        <option value="cartao">Taxa de cartão</option>
                        <option value="financeiro">Financeiro</option>
                      </select>
                    </td>
                    <td>
                      <N valor={p.aliquota} escala={100} min={0} max={100} disabled={ro} onChange={(v) => up({ aliquota: v })} />
                    </td>
                    <td>
                      <select value={p.base} aria-label="Base" disabled={ro} onChange={(e) => up({ base: e.target.value as typeof p.base })}>
                        <option value="receita">Receita</option>
                        <option value="servicos">Serviços</option>
                        <option value="materiais">Materiais</option>
                        <option value="lucro">Lucro</option>
                      </select>
                    </td>
                    <td>
                      <button className="link" disabled={ro} onClick={() => setCom({ ...com, percentuais: com.percentuais.filter((_, j) => j !== i) })}>
                        Remover
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button className="sec" disabled={ro} onClick={() => setCom({ ...com, percentuais: [...com.percentuais, { nome: "Novo percentual", tipo: "tributo", aliquota: 0, base: "receita" }] })}>
          Adicionar percentual
        </button>
        <h3>Regras de comissão</h3>
        <div className="scroll">
          <table className="tab">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>Base</th>
                <th>Percentual (%)</th>
                <th>Valor fixo (R$)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {com.regrasComissao.map((r, i) => {
                const up = (x: Partial<RegraComissao>) => setCom({ ...com, regrasComissao: com.regrasComissao.map((q, j) => (j === i ? { ...q, ...x } : q)) });
                return (
                  <tr key={i}>
                    <td>
                      <input value={r.nome} aria-label="Nome" disabled={ro} onChange={(e) => up({ nome: e.target.value })} />
                    </td>
                    <td>
                      <select value={r.tipo} aria-label="Tipo" disabled={ro} onChange={(e) => up({ tipo: e.target.value as RegraComissao["tipo"] })}>
                        <option value="percentual">Percentual</option>
                        <option value="fixa">Valor fixo</option>
                      </select>
                    </td>
                    <td>
                      <select value={r.base} aria-label="Base" disabled={ro} onChange={(e) => up({ base: e.target.value as BaseComissao })}>
                        {Object.entries(BASES_COMISSAO).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <N valor={r.percentual} escala={100} min={0} max={100} disabled={ro || r.tipo === "fixa"} onChange={(v) => up({ percentual: v })} />
                    </td>
                    <td>
                      <N valor={r.valorFixo} min={0} disabled={ro || r.tipo !== "fixa"} onChange={(v) => up({ valorFixo: v })} />
                    </td>
                    <td>
                      <button className="link" disabled={ro} onClick={() => setCom({ ...com, regrasComissao: com.regrasComissao.filter((_, j) => j !== i) })}>
                        Remover
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button className="sec" disabled={ro} onClick={() => setCom({ ...com, regrasComissao: [...com.regrasComissao, { nome: "Nova regra", tipo: "percentual", base: "bruto", percentual: 0, valorFixo: 0 }] })}>
          Adicionar regra
        </button>
        <div className="acoes">
          <button
            disabled={ro}
            onClick={() => {
              if (com.margemMinima > com.margemDesejada) return toast.erro("A margem mínima não pode ser maior que a desejada.");
              g(() => salvarConfig("comercial", com), "Política comercial salva. Vale para novas propostas.");
            }}
          >
            Salvar política comercial
          </button>
        </div>
      </div>

      <div className="cartao">
        <h2>Premissas financeiras</h2>
        <div className="g3">
          <N rotulo="Horizonte de análise" unidade="anos" valor={prem.horizonteAnos} min={1} max={30} disabled={ro} onChange={(v) => setPrem({ ...prem, horizonteAnos: Math.round(v) })} />
          <N rotulo="Reajuste tarifário" unidade="% a.a." escala={100} valor={prem.reajusteTarifario} min={-10} max={30} disabled={ro} onChange={(v) => setPrem({ ...prem, reajusteTarifario: v })} />
          <N rotulo="Inflação" unidade="% a.a." escala={100} valor={prem.inflacao} min={-10} max={30} disabled={ro} onChange={(v) => setPrem({ ...prem, inflacao: v })} />
          <N rotulo="TMA (taxa de desconto)" unidade="% a.a." escala={100} valor={prem.tma} min={0} max={50} disabled={ro} onChange={(v) => setPrem({ ...prem, tma: v })} />
          <N rotulo="Degradação anual" unidade="% a.a." escala={100} valor={prem.degradacaoAnual} min={0} max={5} disabled={ro} onChange={(v) => setPrem({ ...prem, degradacaoAnual: v })} />
          <N rotulo="Degradação no 1º ano" unidade="%" escala={100} valor={prem.degradacaoAno1} min={0} max={10} disabled={ro} onChange={(v) => setPrem({ ...prem, degradacaoAno1: v })} />
          <N rotulo="O&M anual" unidade="% do investimento" escala={100} valor={prem.opexAnualPct} min={0} max={10} disabled={ro} onChange={(v) => setPrem({ ...prem, opexAnualPct: v })} />
          <N rotulo="Valor residual" unidade="% do investimento" escala={100} valor={prem.valorResidualPct} min={0} max={50} disabled={ro} onChange={(v) => setPrem({ ...prem, valorResidualPct: v })} />
          <N rotulo="Fio B a partir de 2029" unidade="%" escala={100} valor={prem.fioBPos2028} min={0} max={100} disabled={ro} onChange={(v) => setPrem({ ...prem, fioBPos2028: v })} />
          <N rotulo="Troca do inversor no ano" valor={prem.substituicaoInversorAno} min={0} max={30} disabled={ro} onChange={(v) => setPrem({ ...prem, substituicaoInversorAno: Math.round(v) })} />
          <N rotulo="Fator de emissão" unidade="tCO₂/MWh" valor={prem.fatorEmissaoTco2Mwh} min={0} max={2} disabled={ro} onChange={(v) => setPrem({ ...prem, fatorEmissaoTco2Mwh: v })} />
        </div>
        <p className="sub">{prem.fonteFatorEmissao}</p>
        <div className="acoes">
          <button disabled={ro} onClick={() => g(() => salvarConfig("premissas", prem), "Premissas salvas. Valem para novas propostas.")}>
            Salvar premissas
          </button>
        </div>
      </div>

      <div className="cartao">
        <h2>Dados da empresa (cabeçalho das propostas)</h2>
        <div className="g3">
          <T rotulo="Nome" valor={emp.nome} disabled={ro} onChange={(v) => setEmp({ ...emp, nome: v })} />
          <T rotulo="CNPJ" valor={emp.cnpj} disabled={ro} onChange={(v) => setEmp({ ...emp, cnpj: v })} />
          <T rotulo="Telefone" valor={emp.telefone} disabled={ro} onChange={(v) => setEmp({ ...emp, telefone: v })} />
          <T rotulo="E-mail" valor={emp.email} disabled={ro} onChange={(v) => setEmp({ ...emp, email: v })} />
          <T rotulo="Cidade/UF" valor={emp.cidade} disabled={ro} onChange={(v) => setEmp({ ...emp, cidade: v })} />
        </div>
        <div className="acoes">
          <button disabled={ro} onClick={() => g(() => salvarConfig("empresa", emp), "Dados da empresa salvos.")}>
            Salvar dados da empresa
          </button>
        </div>
      </div>

      <div className="cartao">
        <h2>Dados de exemplo</h2>
        <p className="sub">Clientes, equipamentos (marcas fictícias) e propostas para conhecer a plataforma. Todos marcados como fictícios.</p>
        <div className="acoes">
          <button className="sec" disabled={ro || ocupado} onClick={() => setConf("carregar")}>
            Carregar exemplos
          </button>
          <button className="sec" disabled={ro || ocupado || !ficticios.length} onClick={() => setConf("limpar")}>
            Excluir exemplos ({ficticios.length})
          </button>
        </div>
      </div>

      <GestaoUsuarios />

      <div className="cartao">
        <h2>Sobre esta versão</h2>
        <p className="sub">
          Versão da plataforma que roda dentro do Claude. Os cálculos usam o mesmo motor determinístico da versão completa. Para entrar é preciso usuário e senha (cadastrados em Usuários e senhas). O papel de cada usuário (Administrador, Comercial ou Consulta) define o que ele faz, dentro do limite do compartilhamento do Claude: só dono e editores do Claude veem
          custos, margens e comissões e cadastram usuários; colaboradores criam e editam propostas; leitores só consultam. A leitura de conta usa a IA do próprio Claude, sem chave de API. Hoje: {dataBR(new Date().toISOString())}.
        </p>
      </div>
    </section>
  );
}

createRoot(document.getElementById("raiz")!).render(
  <PortaoAcesso>
    <App />
  </PortaoAcesso>,
);
iniciar();
iniciarAcesso();
carregarMunicipios();
