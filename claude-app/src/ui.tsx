import { useEffect, useRef, useState, type ReactNode } from "react";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const moeda = (v: number | null | undefined) => (v == null || !isFinite(v) ? "—" : brl.format(v));
export const num = (v: number | null | undefined, d = 2) =>
  v == null || !isFinite(v) ? "—" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
export const int = (v: number | null | undefined) => num(v, 0);
export const pct = (v: number | null | undefined, d = 1) => (v == null || !isFinite(v) ? "—" : `${num(v * 100, d)} %`);
export const dataBR = (d: string | null | undefined) => (d ? new Intl.DateTimeFormat("pt-BR").format(new Date(d)) : "—");
export const anos = (v: number | null | undefined) => {
  if (v == null) return "Não atingido";
  const a = Math.floor(v);
  const m = Math.round((v - a) * 12);
  if (m === 12) return `${a + 1} anos`;
  return m ? `${a} ${a === 1 ? "ano" : "anos"} e ${m} ${m === 1 ? "mês" : "meses"}` : `${a} ${a === 1 ? "ano" : "anos"}`;
};
export function parseNum(s: string): number {
  const t = s.trim();
  if (!t) return NaN;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return Number(norm);
}
const fmtEntrada = (v: number | undefined | null, casas = 6) =>
  v == null || !isFinite(v) ? "" : String(Math.round(v * 10 ** casas) / 10 ** casas).replace(".", ",");

/** Campo numérico que aceita vírgula; `escala` 100 mostra frações como percentual. */
export function N({
  valor,
  onChange,
  escala = 1,
  min,
  max,
  disabled,
  id,
  rotulo,
  unidade,
  dica,
}: {
  valor: number | undefined | null;
  onChange: (v: number) => void;
  escala?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  id?: string;
  rotulo?: string;
  unidade?: string;
  dica?: string;
}) {
  const [txt, setTxt] = useState(fmtEntrada(valor == null ? null : valor * escala));
  const foco = useRef(false);
  useEffect(() => {
    if (!foco.current) setTxt(fmtEntrada(valor == null ? null : valor * escala));
  }, [valor, escala]);
  const n = parseNum(txt);
  const invalido = txt.trim() !== "" && (!isFinite(n) || (min != null && n < min) || (max != null && n > max));
  const input = (
    <span className="num">
      <input
        id={id}
        inputMode="decimal"
        value={txt}
        disabled={disabled}
        aria-invalid={invalido || undefined}
        onFocus={() => (foco.current = true)}
        onBlur={() => {
          foco.current = false;
          setTxt(fmtEntrada(valor == null ? null : valor * escala));
        }}
        onChange={(e) => {
          setTxt(e.target.value);
          const v = parseNum(e.target.value);
          if (e.target.value.trim() === "") onChange(0);
          else if (isFinite(v)) onChange(v / escala);
        }}
      />
      {unidade && <small>{unidade}</small>}
    </span>
  );
  if (!rotulo) return input;
  return (
    <label className="campo">
      <span>{rotulo}</span>
      {input}
      {dica && <em>{dica}</em>}
    </label>
  );
}

export function T({ rotulo, valor, onChange, disabled, placeholder, longo }: { rotulo: string; valor: string | undefined; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; longo?: boolean }) {
  return (
    <label className="campo">
      <span>{rotulo}</span>
      {longo ? (
        <textarea value={valor ?? ""} disabled={disabled} placeholder={placeholder} rows={3} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={valor ?? ""} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

export function S<V extends string>({ rotulo, valor, opcoes, onChange, disabled }: { rotulo: string; valor: V; opcoes: [V, string][]; onChange: (v: V) => void; disabled?: boolean }) {
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <select value={valor} disabled={disabled} onChange={(e) => onChange(e.target.value as V)}>
        {opcoes.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Kpi({ rotulo, valor, sub, destaque }: { rotulo: string; valor: ReactNode; sub?: ReactNode; destaque?: boolean }) {
  return (
    <div className={destaque ? "kpi destaque" : "kpi"}>
      <span>{rotulo}</span>
      <b>{valor}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function Aviso({ tipo = "info", children }: { tipo?: "info" | "alerta" | "erro" | "ok"; children: ReactNode }) {
  return <div className={`aviso ${tipo}`}>{children}</div>;
}

export function Selo({ cor, children }: { cor: string; children: ReactNode }) {
  return <span className={`selo ${cor}`}>{children}</span>;
}

/** Barras mensais (HTML) comparando duas séries. */
export function BarrasMensais({ a, b, rotA, rotB }: { a: number[]; b?: number[]; rotA: string; rotB?: string }) {
  const meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const max = Math.max(1, ...a, ...(b ?? []));
  return (
    <div className="mensal">
      <div className="legenda">
        <span className="la">{rotA}</span>
        {rotB && <span className="lb">{rotB}</span>}
      </div>
      <div className="colunas">
        {meses.map((m, i) => (
          <div key={m} className="col" title={`${m}: ${rotA} ${int(a[i])} kWh${b ? ` · ${rotB} ${int(b[i])} kWh` : ""}`}>
            <div className="pares">
              <i className="ba" style={{ height: `${(a[i] / max) * 100}%` }} />
              {b && <i className="bb" style={{ height: `${(b[i] / max) * 100}%` }} />}
            </div>
            <small>{m}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Fluxo de caixa acumulado: barras acima/abaixo de zero. */
export function FluxoAcumulado({ valores }: { valores: number[] }) {
  const max = Math.max(1, ...valores.map(Math.abs));
  const temNeg = valores.some((v) => v < 0);
  const temPos = valores.some((v) => v > 0);
  const posMax = Math.max(0, ...valores);
  const negMax = Math.max(0, ...valores.map((v) => -v));
  const total = posMax + negMax || 1;
  return (
    <div className="fluxo" aria-label="Fluxo de caixa acumulado por ano">
      <div className="fx-area">
        {valores.map((v, i) => (
          <div key={i} className="fx-col" title={`Ano ${i}: ${moeda(v)}`}>
            <div className="fx-pos" style={{ height: `${(posMax / total) * 100}%` }}>
              {v > 0 && <i style={{ height: `${(v / (posMax || 1)) * 100}%` }} />}
            </div>
            <div className="fx-neg" style={{ height: `${(negMax / total) * 100}%` }}>
              {v < 0 && <i style={{ height: `${(-v / (negMax || 1)) * 100}%` }} />}
            </div>
          </div>
        ))}
      </div>
      <div className="fx-eixo">
        <small>Ano 0</small>
        <small>Ano {valores.length - 1}</small>
      </div>
      {!temNeg && !temPos && <small>Sem dados</small>}
      <span hidden>{max}</span>
    </div>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<{ t: string; erro?: boolean } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const h = setTimeout(() => setMsg(null), msg.erro ? 7000 : 3500);
    return () => clearTimeout(h);
  }, [msg]);
  const el = msg ? (
    <div className={msg.erro ? "toast erro" : "toast"} role="status">
      {msg.t}
    </div>
  ) : null;
  return { el, ok: (t: string) => setMsg({ t }), erro: (e: unknown) => setMsg({ t: e instanceof Error ? e.message : String(e), erro: true }) };
}

/** Caixa de confirmação embutida (o Claude bloqueia confirm()). */
export function Confirmar({ texto, onSim, onNao }: { texto: string; onSim: () => void; onNao: () => void }) {
  return (
    <div className="modal" role="dialog" aria-modal="true">
      <div className="caixa">
        <p>{texto}</p>
        <div className="acoes">
          <button className="sec" onClick={onNao} autoFocus>
            Cancelar
          </button>
          <button className="perigo" onClick={onSim}>
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
}
