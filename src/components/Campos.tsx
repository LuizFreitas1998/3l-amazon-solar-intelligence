"use client";
import { useState } from "react";
import { parseNum } from "@/lib/format";

const fmt = (v: number | null | undefined, casas = 4) =>
  v == null || !Number.isFinite(v) ? "" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: casas, useGrouping: false }).format(v);

/** Campo numérico em formato brasileiro. `percentual` mostra ×100 e devolve fração. */
export function CampoNum({
  rotulo, valor, onChange, unidade, percentual, casas = 4, desabilitado, dica, className = "",
}: {
  rotulo?: string; valor: number | null | undefined; onChange: (v: number) => void; unidade?: string;
  percentual?: boolean; casas?: number; desabilitado?: boolean; dica?: string; className?: string;
}) {
  const exibir = (v: number | null | undefined) => fmt(v == null ? v : percentual ? v * 100 : v, casas);
  // Enquanto o campo está em edição, mostra o texto digitado; fora dele, o valor formatado.
  const [txt, setTxt] = useState<string | null>(null);
  return (
    <label className={`block ${className}`} title={dica}>
      {rotulo && <span className="rotulo">{rotulo}{unidade && <span className="opacity-60"> ({unidade})</span>}</span>}
      <input
        className="input tabular-nums"
        inputMode="decimal"
        value={txt ?? exibir(valor)}
        disabled={desabilitado}
        onFocus={() => setTxt(exibir(valor))}
        onBlur={() => setTxt(null)}
        onChange={(e) => {
          setTxt(e.target.value);
          const n = parseNum(e.target.value);
          if (Number.isFinite(n)) onChange(percentual ? n / 100 : n);
        }}
      />
    </label>
  );
}

export function CampoSel<T extends string>({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: T; opcoes: [T, string][]; onChange: (v: T) => void }) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <select className="input" value={valor} onChange={(e) => onChange(e.target.value as T)}>
        {opcoes.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  );
}
