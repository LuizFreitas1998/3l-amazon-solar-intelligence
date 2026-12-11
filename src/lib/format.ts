const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const moeda = (v: number | null | undefined) => (v == null || !isFinite(v) ? "—" : brl.format(v));
export const num = (v: number | null | undefined, d = 2) =>
  v == null || !isFinite(v) ? "—" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
export const int = (v: number | null | undefined) => num(v, 0);
export const pct = (v: number | null | undefined, d = 1) => (v == null || !isFinite(v) ? "—" : `${num(v * 100, d)} %`);
export const data = (d: Date | string | null | undefined) => (d ? new Intl.DateTimeFormat("pt-BR").format(new Date(d)) : "—");
export const dataHora = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(d)) : "—";
export const anos = (v: number | null | undefined) => {
  if (v == null) return "Não atingido no horizonte";
  const a = Math.floor(v);
  const m = Math.round((v - a) * 12);
  return m === 12 ? `${a + 1} anos` : `${a} anos e ${m} ${m === 1 ? "mês" : "meses"}`;
};
/** Converte texto em número aceitando formato brasileiro (1.234,56). */
export function parseNum(s: FormDataEntryValue | string | null | undefined): number {
  if (s == null) return NaN;
  const t = String(s).trim();
  if (!t) return NaN;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return Number(norm);
}
