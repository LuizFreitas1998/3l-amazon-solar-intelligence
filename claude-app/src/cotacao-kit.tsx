/** Aba Custos: custo do kit pela Aldo Solar e pela Belenus, com destaque do menor preço e escolha pelo usuário. */
import { useEffect, useMemo, useState } from "react";
import { FORNECEDORES, candidatosKit, indiceMenor, numeroBR } from "@/lib/catalogo";
import type { CotacaoKit, EstadoProposta } from "@/lib/proposta";
import { useEstado } from "./store";
import { useCatalogo, iniciarCatalogo, catalogoVigente, auditar } from "./catalogo-store";
import { Selo, moeda } from "./ui";

const dataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "não informado");
const vazia = (fornecedor: string): CotacaoKit => ({ fornecedor, valor: null, origem: "não informado" });

export function CotacaoKitFornecedores({ e, set, kwp, codigo }: { e: EstadoProposta; set: (f: (e: EstadoProposta) => void) => void; kwp: number; codigo?: string }) {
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
  const usar = (c: CotacaoKit) => {
    if (c.valor === null) return;
    set((x) => {
      const lista = FORNECEDORES.map((ff) => x.cotacoesKit?.find((k) => k.fornecedor === ff) ?? vazia(ff));
      x.cotacoesKit = lista.map((k) => ({ ...k, escolhida: k.fornecedor === c.fornecedor, escolhidaEm: k.fornecedor === c.fornecedor ? new Date().toISOString() : undefined }));
      if (x.custosKit) x.custosKit = { ...x.custosKit, valorKit: { valor: c.valor!, base: "total" } };
    });
    auditar(`Kit escolhido${codigo ? ` na proposta ${codigo}` : ""}: ${c.fornecedor}`, `${moeda(c.valor)} (${c.origem})`).catch(() => {});
  };
  const desatualizada = escolhida && valorKit && (valorKit.base !== "total" || Math.abs(valorKit.valor - (escolhida.valor ?? 0)) > 0.005);

  return (
    <div className="cot-kit">
      <h4>Custo do kit por fornecedor</h4>
      <p className="sub">Informe ou puxe do catálogo o custo do kit em cada fornecedor. O menor preço fica destacado; você escolhe qual vai para o Valor do Kit.</p>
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
                    if (k) gravar(c.fornecedor, { valor: k.valor, origem: k.origem, referencia: k.chave, consultadoEm: k.consultadoEm, precoConfirmado: k.precoConfirmado });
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
