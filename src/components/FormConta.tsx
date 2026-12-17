"use client";
import { useMemo, useState } from "react";
import { CAMPOS_CONTA, derivadosConta, type DadosConta } from "@/lib/domain";
import { moeda, num, parseNum } from "@/lib/format";

/** Texto mostrado para opções gravadas sem acento. */
const ROTULO_OPCAO: Record<string, string> = { monofasico: "Monofásico", bifasico: "Bifásico", trifasico: "Trifásico" };

function paraTexto(v: unknown, tipo: string) {
  if (v == null || v === "") return "";
  if (tipo === "percentual") return num((v as number) * 100, 2);
  if (typeof v === "number") return String(v).replace(".", ",");
  return String(v);
}

export function FormConta({
  dados,
  confianca,
  children,
}: {
  dados: DadosConta;
  confianca?: Record<string, number> | null;
  children?: React.ReactNode;
}) {
  const [hist, setHist] = useState<string[]>(Array.from({ length: 12 }, (_, i) => paraTexto(dados.historico?.[i] || "", "numero")));
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(CAMPOS_CONTA.map((c) => [c.chave, paraTexto(dados[c.chave], c.tipo)])),
  );
  const atual: DadosConta = useMemo(() => {
    const d: Record<string, unknown> = { historico: hist.map((h) => parseNum(h) || 0) };
    for (const c of CAMPOS_CONTA) {
      const v = valores[c.chave];
      if (!v) continue;
      d[c.chave] = c.tipo === "texto" ? v : c.tipo === "percentual" ? parseNum(v) / 100 : parseNum(v);
    }
    return d as unknown as DadosConta;
  }, [hist, valores]);
  const der = derivadosConta(atual);
  const grupos = [...new Set(CAMPOS_CONTA.map((c) => c.grupo))];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        {grupos.map((g) => (
          <fieldset key={g} className="card">
            <legend className="px-1 text-sm font-semibold">{g}</legend>
            <div className="grid gap-3 md:grid-cols-3">
              {CAMPOS_CONTA.filter((c) => c.grupo === g).map((c) => {
                const conf = confianca?.[c.chave];
                const vazio = !valores[c.chave];
                const baixa = conf != null && conf < 0.7;
                const cls = baixa ? "!border-amber-500 !bg-amber-500/5" : vazio && c.essencial ? "!border-red-400/70" : "";
                return (
                  <div key={c.chave}>
                    <label className="rotulo" htmlFor={c.chave}>
                      {c.rotulo} {c.unidade && <span className="opacity-60">({c.unidade})</span>}
                      {c.essencial && <span className="text-red-500"> *</span>}
                      {conf != null && (
                        <span className={`ml-1 ${baixa ? "text-amber-600" : "text-emerald-600"}`}>IA {Math.round(conf * 100)} %</span>
                      )}
                    </label>
                    {c.opcoes ? (
                      <select
                        id={c.chave}
                        name={c.chave}
                        value={valores[c.chave]}
                        onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })}
                        className={`input ${cls}`}
                      >
                        <option value="">Não identificado</option>
                        {c.opcoes.map((o) => <option key={o} value={o}>{ROTULO_OPCAO[o] ?? o}</option>)}
                      </select>
                    ) : (
                      <input
                        id={c.chave}
                        name={c.chave}
                        value={valores[c.chave]}
                        inputMode={c.tipo === "texto" ? "text" : "decimal"}
                        onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })}
                        className={`input ${cls}`}
                        placeholder={vazio ? "Não identificado" : undefined}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
        ))}
        <fieldset className="card">
          <legend className="px-1 text-sm font-semibold">Histórico de consumo (12 meses, kWh)</legend>
          <p className="mb-3 text-xs text-suave">Do mês mais antigo (1) ao mais recente (12), como impresso na fatura. Informe o mês correspondente quando conhecido.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {hist.map((h, i) => (
              <div key={i}>
                <input
                  name={`histMes_${i}`}
                  defaultValue={dados.historicoMeses?.[i] ?? ""}
                  placeholder={`Mês ${i + 1}`}
                  className="mb-1 w-full bg-transparent text-xs text-suave outline-none"
                />
                <input
                  name={`hist_${i}`}
                  value={h}
                  inputMode="decimal"
                  onChange={(e) => setHist(hist.map((x, j) => (j === i ? e.target.value : x)))}
                  className={`input ${!h ? "!border-red-400/70" : ""}`}
                />
              </div>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="space-y-4">
        <div className="card sticky top-20 space-y-3">
          <h3 className="font-semibold">Indicadores calculados</h3>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-suave">Consumo anual</dt><dd className="num">{num(der.anual, 0)} kWh</dd>
            <dt className="text-suave">Consumo médio</dt><dd className="num">{num(der.medio, 0)} kWh/mês</dd>
            <dt className="text-suave">Custo efetivo</dt><dd className="num">{der.custoEfetivo ? `${moeda(der.custoEfetivo)}/kWh` : "—"}</dd>
            <dt className="text-suave">Tarifa c/ tributos</dt><dd className="num">{der.tarifaComTributos ? `${moeda(der.tarifaComTributos)}/kWh` : "—"}</dd>
          </dl>
          <p className="text-xs text-suave">Custo efetivo = (valor total − CIP) ÷ consumo do mês. Tarifa com tributos = (TE + TUSD) ÷ (1 − ICMS − PIS − COFINS).</p>
          {der.pendencias.length > 0 && (
            <div className="rounded-xl border border-red-400/40 bg-red-500/5 p-3 text-xs">
              <div className="mb-1 font-semibold text-red-700 dark:text-red-300">Não identificados</div>
              <ul className="list-disc pl-4">{der.pendencias.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {der.inconsistencias.length > 0 && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/5 p-3 text-xs">
              <div className="mb-1 font-semibold text-amber-700 dark:text-amber-300">Possíveis inconsistências</div>
              <ul className="list-disc pl-4">{der.inconsistencias.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
