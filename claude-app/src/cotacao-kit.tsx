/** Aba Custos: custo do kit pela Aldo Solar e pela Belenus, com destaque do menor preço e escolha pelo usuário. */
import { useEffect, useMemo, useState } from "react";
import { FORNECEDORES, candidatosKit, opcoesDeKit, indiceMenor, numeroBR, type CandidatoKit } from "@/lib/catalogo";
import { itensDoDimensionamento, type CotacaoKit, type EstadoProposta, type ItemKit, type ResultadoProposta } from "@/lib/proposta";
import { useEstado } from "./store";
import { useCatalogo, iniciarCatalogo, catalogoVigente, auditar } from "./catalogo-store";
import { Selo, moeda } from "./ui";

const dataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "não informado");
const vazia = (fornecedor: string): CotacaoKit => ({ fornecedor, valor: null, origem: "não informado" });

type SetE = (f: (e: EstadoProposta) => void) => void;

/** Kits dos dois fornecedores e a seleção que leva o valor ao Valor do Kit e os itens à proposta. */
function useKits(e: EstadoProposta, set: SetE, kwp: number, codigo?: string) {
  const st = useEstado();
  const cat = useCatalogo();
  useEffect(() => {
    if (st.verCustos) iniciarCatalogo();
  }, [st.verCustos]);
  const catalogo = useMemo(() => catalogoVigente(cat.lotes), [cat.lotes]);
  const lista = opcoesDeKit(FORNECEDORES, catalogo, Object.values(cat.opcoes), kwp);
  const escolhida = e.cotacoesKit?.find((c) => c.escolhida);
  const selecionar = (k: CandidatoKit) => {
    if (k.valor === null) return;
    const agora = new Date().toISOString();
    set((x) => {
      const l = FORNECEDORES.map((ff) => x.cotacoesKit?.find((c) => c.fornecedor === ff) ?? vazia(ff));
      x.cotacoesKit = l.map((c) =>
        c.fornecedor === k.fornecedor
          ? { ...c, valor: k.valor, origem: k.origem, referencia: k.chave, consultadoEm: k.consultadoEm, precoConfirmado: k.precoConfirmado, itens: k.itens, escolhida: true, escolhidaEm: agora }
          : { ...c, escolhida: false, escolhidaEm: undefined },
      );
      if (x.custosKit) x.custosKit = { ...x.custosKit, valorKit: { valor: k.valor!, base: "total" } };
    });
    auditar(`Kit selecionado${codigo ? ` na proposta ${codigo}` : ""}: ${k.fornecedor}`, `${k.nome}, ${moeda(k.valor)} (${k.origem})`).catch(() => {});
  };
  return { lista, escolhida, selecionar, carregando: cat.status !== "ok" };
}

/** Aba Equipamentos: kits dos fornecedores com conteúdo e comparativo de preço de custo. */
export function KitsFornecedores({ e, set, res, codigo }: { e: EstadoProposta; set: SetE; res: ResultadoProposta; codigo?: string }) {
  const { lista, escolhida, selecionar } = useKits(e, set, res.kwp, codigo);
  return (
    <div className="cot-kit">
      <h3>Kits dos fornecedores (Aldo Solar × Belenus)</h3>
      <p className="sub">
        Compare o preço de custo dos kits, veja o conteúdo de cada um e selecione. O kit selecionado vai para o Valor do Kit (aba Custos e preço) e os itens dele para a proposta.
        {res.kwp > 0 && ` Os kits de potência mais próxima de ${res.kwp.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kWp aparecem primeiro.`}
      </p>
      <ListaKits lista={lista} escolhida={escolhida?.referencia} onSelecionar={selecionar} comparar />
    </div>
  );
}

export function CotacaoKitFornecedores({ e, set, res, codigo }: { e: EstadoProposta; set: SetE; res: ResultadoProposta; codigo?: string }) {
  const kwp = res.kwp;
  const st = useEstado();
  const cat = useCatalogo();
  useEffect(() => {
    if (st.verCustos) iniciarCatalogo();
  }, [st.verCustos]);
  const catalogo = useMemo(() => catalogoVigente(cat.lotes), [cat.lotes]);
  const opcoes = Object.values(cat.opcoes);
  const cots = FORNECEDORES.map((f) => e.cotacoesKit?.find((c) => c.fornecedor === f) ?? vazia(f));
  const menor = indiceMenor(cots);
  const escolhida = cots.find((c) => c.escolhida);
  const valorKit = e.custosKit?.valorKit;

  const gravar = (f: string, c: Partial<CotacaoKit>) =>
    set((x) => {
      const lista = FORNECEDORES.map((ff) => x.cotacoesKit?.find((k) => k.fornecedor === ff) ?? vazia(ff));
      x.cotacoesKit = lista.map((k) => (k.fornecedor === f ? { ...k, ...c, escolhida: false, escolhidaEm: undefined } : k));
    });
  const gravarItens = (f: string, itens: ItemKit[]) =>
    set((x) => {
      const lista = FORNECEDORES.map((ff) => x.cotacoesKit?.find((k) => k.fornecedor === ff) ?? vazia(ff));
      x.cotacoesKit = lista.map((k) => (k.fornecedor === f ? { ...k, itens } : k));
    });
  const usar = (c: CotacaoKit) => {
    if (c.valor === null) return;
    set((x) => {
      const lista = FORNECEDORES.map((ff) => x.cotacoesKit?.find((k) => k.fornecedor === ff) ?? vazia(ff));
      x.cotacoesKit = lista.map((k) => ({ ...k, escolhida: k.fornecedor === c.fornecedor, escolhidaEm: k.fornecedor === c.fornecedor ? new Date().toISOString() : undefined }));
      if (x.custosKit) x.custosKit = { ...x.custosKit, valorKit: { valor: c.valor!, base: "total" } };
    });
    auditar(`Kit escolhido${codigo ? ` na proposta ${codigo}` : ""}: ${c.fornecedor}`, `${moeda(c.valor)} (${c.origem})`).catch(() => {});
  };
  const { lista, selecionar } = useKits(e, set, kwp, codigo);
  const desatualizada = escolhida && valorKit && (valorKit.base !== "total" || Math.abs(valorKit.valor - (escolhida.valor ?? 0)) > 0.005);

  return (
    <div className="cot-kit">
      <h4>Opções de kit (Aldo Solar e Belenus)</h4>
      <p className="sub">Kits dos dois fornecedores, do menor para o maior preço{kwp > 0 ? ` (os de potência mais próxima de ${kwp.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kWp primeiro)` : ""}. Veja o conteúdo e selecione: o valor vai para o Valor do Kit e os itens para a proposta.</p>
      <ListaKits lista={lista} escolhida={escolhida?.referencia} onSelecionar={selecionar} />
      <h4>Custo do kit por fornecedor</h4>
      <p className="sub">Também dá para digitar a cotação de cada fornecedor. O menor preço fica destacado; você escolhe qual vai para o Valor do Kit.</p>
      <div className="cot-grade">
        {cots.map((c, i) => {
          const cands = candidatosKit(c.fornecedor, catalogo, opcoes, kwp);
          const eMenor = menor === i && cots.filter((x) => x.valor !== null && x.valor > 0).length > 1;
          return (
            <div key={c.fornecedor} className={`cot-card${c.escolhida ? " escolhida" : ""}${eMenor ? " menor" : ""}`}>
              <div className="cot-topo">
                <b>{c.fornecedor}</b>
                {eMenor && <Selo cor="verde">menor preço</Selo>}
                {c.escolhida && <Selo cor="laranja">escolhido</Selo>}
              </div>
              <label className="campo">
                <span>Origem do valor</span>
                <select
                  value={c.referencia ?? (c.valor !== null ? "manual" : "")}
                  onChange={(ev) => {
                    const v = ev.target.value;
                    if (v === "") return gravar(c.fornecedor, { valor: null, origem: "não informado", referencia: undefined, consultadoEm: undefined, precoConfirmado: undefined });
                    if (v === "manual") return gravar(c.fornecedor, { origem: "Digitado (cotação do fornecedor)", referencia: "manual", consultadoEm: new Date().toISOString(), precoConfirmado: false });
                    const k = cands.find((x) => x.chave === v);
                    if (k) gravar(c.fornecedor, { valor: k.valor, origem: k.origem, referencia: k.chave, consultadoEm: k.consultadoEm, precoConfirmado: k.precoConfirmado, itens: k.itens });
                  }}
                >
                  <option value="">Não informado</option>
                  <option value="manual">Digitar valor da cotação</option>
                  {cands.map((k) => (
                    <option key={k.chave} value={k.chave}>
                      {k.rotulo} · {k.valor === null ? "sem preço" : moeda(k.valor)}
                    </option>
                  ))}
                </select>
              </label>
              {(c.referencia === "manual" || (c.valor !== null && !c.referencia)) && <ValorManual valor={c.valor} onChange={(v) => gravar(c.fornecedor, { valor: v, origem: "Digitado (cotação do fornecedor)", referencia: "manual", consultadoEm: new Date().toISOString(), precoConfirmado: false })} />}
              {!cands.length && <p className="sub">Nenhum kit nem orçamento desta fonte no catálogo. Consulte o fornecedor em Catálogo e orçamento ou digite o valor.</p>}
              <div className="cot-valor">{c.valor === null ? <span className="nao-inf">não informado</span> : moeda(c.valor)}</div>
              <small className="sub">
                {c.origem}
                {c.consultadoEm && ` · ${c.referencia === "manual" ? "informado em" : "consulta de"} ${dataHora(c.consultadoEm)}`}
                {c.valor !== null && !c.precoConfirmado && " · não confirmado"}
              </small>
              <ItensKit itens={c.itens ?? []} onChange={(it) => gravarItens(c.fornecedor, it)} doDimensionamento={() => itensDoDimensionamento(e, res)} />
              <button className={c.escolhida ? "sec" : ""} disabled={c.valor === null || !!c.escolhida} onClick={() => usar(c)}>
                {c.escolhida ? "Em uso no Valor do Kit" : "Usar este kit"}
              </button>
            </div>
          );
        })}
      </div>
      {escolhida && menor !== null && cots[menor].fornecedor !== escolhida.fornecedor && (
        <p className="sub alerta-txt">
          O kit escolhido ({escolhida.fornecedor}) custa {moeda((escolhida.valor ?? 0) - (cots[menor].valor ?? 0))} a mais que o de menor preço ({cots[menor].fornecedor}).
        </p>
      )}
      {desatualizada && <p className="sub alerta-txt">O Valor do Kit abaixo foi alterado depois da escolha e não corresponde mais à cotação de {escolhida!.fornecedor}.</p>}
    </div>
  );
}

function ListaKits({ lista, escolhida, onSelecionar, comparar }: { lista: CandidatoKit[]; escolhida?: string; onSelecionar: (k: CandidatoKit) => void; comparar?: boolean }) {
  const [aberto, setAberto] = useState<string | null>(null);
  if (!lista.length)
    return (
      <p className="sub kits-vazio">
        Nenhum kit da Aldo Solar ou da Belenus no catálogo ainda. Importe a tabela ou o print de kits em <a href="#catalogo">Catálogo e orçamento</a>; com a coluna
        &quot;Composição&quot; (ex.: 8x Módulo 585 W | 1x Inversor 5 kW) o conteúdo de cada kit aparece aqui.
      </p>
    );
  const precos = lista.filter((k) => k.valor !== null && k.valor > 0 && !k.foraDaFaixa).map((k) => k.valor!);
  const menor = precos.length > 1 ? Math.min(...precos) : null;
  const base = precos.length ? Math.min(...precos) : null;
  const fmt = (v: number, d = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const comKwp = lista.filter((k) => k.valor && k.kwp);
  return (
    <>
    {comparar && comKwp.length > 1 && (
      <div className="scroll">
        <table className="tab comp-kits">
          <thead>
            <tr>
              <th>Fornecedor</th>
              <th>Kit</th>
              <th>kWp</th>
              <th>Preço de custo</th>
              <th>R$/Wp</th>
              <th>Diferença p/ o menor</th>
            </tr>
          </thead>
          <tbody>
            {lista.filter((k) => k.valor !== null).map((k) => (
              <tr key={k.chave} className={escolhida === k.chave ? "sel" : ""}>
                <td>{k.fornecedor}</td>
                <td>{k.nome}{k.foraDaFaixa ? ` (${k.foraDaFaixa} do dimensionado)` : ""}</td>
                <td>{k.kwp ? fmt(k.kwp) : "—"}</td>
                <td>{moeda(k.valor)}</td>
                <td>{k.kwp ? `R$ ${fmt(k.valor! / (k.kwp * 1000))}` : "—"}</td>
                <td>{base === null || k.foraDaFaixa ? "—" : k.valor === base ? <b>menor preço</b> : `+${moeda(k.valor! - base)} (+${fmt(((k.valor! - base) / base) * 100, 1)} %)`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    <ul className="kits">
      {lista.map((k) => {
        const sel = escolhida === k.chave;
        const ab = aberto === k.chave;
        return (
          <li key={k.chave} className={`kit${sel ? " sel" : ""}`}>
            <div className="kit-cab">
              <div className="kit-nome">
                <Selo cor="cinza">{k.fornecedor}</Selo>
                {menor !== null && k.valor === menor && <Selo cor="verde">menor preço</Selo>}
                {sel && <Selo cor="laranja">selecionado</Selo>}
                <b>{k.nome}</b>
                <small className="sub">
                  {k.kwp ? `${k.kwp.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kWp` : "potência não informada"}
                  {k.foraDaFaixa && ` · ${k.foraDaFaixa} do dimensionado`} · {k.origem} · consulta de {dataHora(k.consultadoEm)}
                  {k.valor !== null && !k.precoConfirmado && " · preço não confirmado"}
                </small>
              </div>
              <div className="kit-preco">{k.valor === null ? <span className="nao-inf">sem preço</span> : moeda(k.valor)}</div>
              <div className="kit-acoes">
                <button className="link" aria-expanded={ab} onClick={() => setAberto(ab ? null : k.chave)}>
                  {ab ? "Ocultar conteúdo" : `Ver conteúdo (${k.itens.length})`}
                </button>
                <button className={sel ? "sec" : ""} disabled={k.valor === null || sel} onClick={() => onSelecionar(k)}>
                  {sel ? "Selecionado" : "Selecionar"}
                </button>
              </div>
            </div>
            {ab && (
              <div className="kit-conteudo">
                <ul>
                  {k.itens.map((it, i) => (
                    <li key={i}>
                      <b>{it.quantidade.toLocaleString("pt-BR")} {it.unidade || "un"}</b> {it.descricao}
                    </li>
                  ))}
                </ul>
                {!k.conteudoDetalhado && <p className="sub">O catálogo trouxe só a descrição deste kit. Para listar o conteúdo, importe a tabela com a coluna Composição ou edite os itens depois de selecionar.</p>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
    </>
  );
}

function ValorManual({ valor, onChange }: { valor: number | null; onChange: (v: number | null) => void }) {
  const [txt, setTxt] = useState(valor === null ? "" : String(valor).replace(".", ","));
  return (
    <label className="campo">
      <span>Valor do kit (R$)</span>
      <input
        inputMode="decimal"
        value={txt}
        onChange={(ev) => setTxt(ev.target.value)}
        onBlur={() => {
          const v = txt.trim() === "" ? null : (numeroBR(txt) ?? null);
          if (v !== valor && (v === null || v >= 0)) onChange(v);
        }}
      />
    </label>
  );
}

/** Composição do kit (aparece na proposta comercial, sem preços). */
function ItensKit({ itens, onChange, doDimensionamento }: { itens: ItemKit[]; onChange: (i: ItemKit[]) => void; doDimensionamento: () => ItemKit[] }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="itens-kit">
      <button className="link" onClick={() => setAberto(!aberto)} aria-expanded={aberto}>
        {aberto ? "Ocultar" : "Ver e editar"} itens do kit ({itens.length})
      </button>
      {aberto && (
        <>
          {itens.length ? (
            <ul>
              {itens.map((it, i) => (
                <li key={i}>
                  <input type="number" min={1} aria-label="Quantidade" value={it.quantidade} onChange={(ev) => {
                    const q = Math.max(1, Math.round(Number(ev.target.value) || 1));
                    onChange(itens.map((x, j) => (j === i ? { ...x, quantidade: q } : x)));
                  }} />
                  <input aria-label="Item" value={it.descricao} onChange={(ev) => onChange(itens.map((x, j) => (j === i ? { ...x, descricao: ev.target.value } : x)))} onBlur={(ev) => {
                    if (!ev.target.value.trim()) onChange(itens.filter((_, j) => j !== i));
                  }} />
                  <button className="link" aria-label={`Remover ${it.descricao}`} onClick={() => onChange(itens.filter((_, j) => j !== i))}>
                    Remover
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sub">Sem itens. A proposta mostrará os equipamentos do dimensionamento.</p>
          )}
          <div className="acoes">
            <button className="sec" onClick={() => onChange([...itens, { descricao: "Novo item", quantidade: 1, unidade: "un" }])}>
              Adicionar item
            </button>
            <button className="sec" onClick={() => onChange([...doDimensionamento(), ...itens.filter((x) => !/^(m[oó]dulo|inversor|bateria)/i.test(x.descricao))])}>
              Usar módulos e inversores do dimensionamento
            </button>
          </div>
        </>
      )}
    </div>
  );
}
