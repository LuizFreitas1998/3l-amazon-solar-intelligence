/**
 * Motor financeiro determinístico.
 * Todas as funções são puras: mesma entrada, mesma saída. Sem IA.
 * Convenção: fluxos[0] é o ano 0 (investimento, normalmente negativo).
 */

export interface CalcStep {
  label: string;
  formula: string;
  value: number | string | null;
  unit?: string;
}

/** Valor Presente Líquido. */
export function npv(rate: number, flows: number[]): number {
  return flows.reduce((acc, f, t) => acc + f / Math.pow(1 + rate, t), 0);
}

/**
 * Taxa Interna de Retorno por bisseção com refinamento de Newton.
 * Retorna null quando não há troca de sinal (TIR inexistente) no intervalo (-99%, 1000%).
 */
export function irr(flows: number[]): number | null {
  const hasNeg = flows.some((f) => f < 0);
  const hasPos = flows.some((f) => f > 0);
  if (!hasNeg || !hasPos) return null;
  let lo = -0.9999;
  let hi = 10;
  let fLo = npv(lo, flows);
  const fHi = npv(hi, flows);
  if (fLo * fHi > 0) {
    // procura uma troca de sinal numa grade antes de desistir
    let prevR = lo;
    let prevV = fLo;
    let found = false;
    for (let r = -0.99; r <= 10; r += 0.01) {
      const v = npv(r, flows);
      if (prevV * v <= 0) {
        lo = prevR;
        hi = r;
        found = true;
        break;
      }
      prevR = r;
      prevV = v;
    }
    if (!found) return null;
    fLo = npv(lo, flows);
  }
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid, flows);
    if (Math.abs(fMid) < 1e-10 || hi - lo < 1e-12) return mid;
    if (fLo * fMid < 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

/** TIR Modificada: reinvestimento dos fluxos positivos e financiamento dos negativos. */
export function mirr(flows: number[], financeRate: number, reinvestRate: number): number | null {
  const n = flows.length - 1;
  if (n < 1) return null;
  let pvNeg = 0;
  let fvPos = 0;
  flows.forEach((f, t) => {
    if (f < 0) pvNeg += f / Math.pow(1 + financeRate, t);
    else fvPos += f * Math.pow(1 + reinvestRate, n - t);
  });
  if (pvNeg === 0 || fvPos === 0) return null;
  return Math.pow(fvPos / -pvNeg, 1 / n) - 1;
}

/**
 * Payback com interpolação linear dentro do ano em que o acumulado cruza zero.
 * Retorna null quando o payback não é atingido no horizonte.
 */
export function payback(flows: number[]): number | null {
  let acc = flows[0];
  if (acc >= 0) return 0;
  for (let t = 1; t < flows.length; t++) {
    const prev = acc;
    acc += flows[t];
    if (acc >= 0) {
      return t - 1 + -prev / flows[t];
    }
  }
  return null;
}

export function discountedFlows(rate: number, flows: number[]): number[] {
  return flows.map((f, t) => f / Math.pow(1 + rate, t));
}

/** Parcela do sistema PRICE. */
export function pmt(rate: number, n: number, pv: number): number {
  if (rate === 0) return pv / n;
  return (pv * rate) / (1 - Math.pow(1 + rate, -n));
}

export function annualToMonthly(rate: number): number {
  return Math.pow(1 + rate, 1 / 12) - 1;
}

export function round(v: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}
