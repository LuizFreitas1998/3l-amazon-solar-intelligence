/**
 * Viabilidade econômico-financeira do cliente (até 30 anos) com memória de cálculo.
 * A rentabilidade comercial da 3L Amazon é tratada em pricing.ts (DRE do projeto).
 */
import { balancoAnual, percentualFioB, type Enquadramento, type Tarifa } from "./ongrid";
import { npv, irr, mirr, payback, discountedFlows, type CalcStep } from "./finance";

export interface ViabilidadeInput {
  capex: number;
  horizonteAnos: number; // até 30
  geracaoMensalAno1: number[];
  consumoMensal: number[];
  tarifa: Tarifa;
  disponibilidadeKwh: number;
  simultaneidade: number;
  enquadramento: Enquadramento;
  anoInicio: number;
  fioBPos2028?: number;
  reajusteTarifario: number; // a.a.
  inflacao: number; // a.a., corrige OPEX e substituições
  tma: number; // taxa de desconto a.a.
  degradacaoAnual: number; // fração a.a. após o ano 1
  degradacaoAno1?: number; // degradação inicial (LID), opcional
  opexAnualPct: number; // fração do CAPEX por ano (manutenção preventiva + corretiva + seguro)
  substituicaoInversor?: { ano: number; custo: number };
  substituicaoBateria?: { ano: number; custo: number };
  valorResidualPct: number; // fração do CAPEX recebida no último ano
  fatorEmissaoTco2Mwh: number;
}

export interface LinhaFluxo {
  ano: number;
  anoCalendario: number;
  geracao: number;
  pctFioB: number;
  economia: number;
  opex: number;
  substituicoes: number;
  residual: number;
  fluxo: number;
  acumulado: number;
  fluxoDescontado: number;
  acumuladoDescontado: number;
}

export interface ViabilidadeResult {
  fluxos: LinhaFluxo[];
  paybackSimples: number | null;
  paybackDescontado: number | null;
  tir: number | null;
  tirm: number | null;
  vpl: number;
  roi: number;
  indiceLucratividade: number;
  beneficioCusto: number;
  lcoe: number;
  economiaAno1: number;
  economiaMensalAno1: number;
  economiaAcumulada: number;
  geracaoTotal: number;
  co2EvitadoT: number;
  mensagens: string[];
  memoria: CalcStep[];
}

export function analisarViabilidade(i: ViabilidadeInput): ViabilidadeResult {
  if (!(i.capex > 0)) throw new Error("CAPEX deve ser maior que zero.");
  const N = Math.min(Math.max(Math.round(i.horizonteAnos), 1), 30);
  const memoria: CalcStep[] = [];
  const mensagens: string[] = [];
  const linhas: LinhaFluxo[] = [];
  const flows: number[] = [-i.capex];
  let credito = 0;
  let geracaoTotal = 0;
  let pvGeracao = 0;
  let pvCustos = i.capex;
  let acumulado = -i.capex;
  let acumuladoDesc = -i.capex;
  const g0 = i.geracaoMensalAno1.reduce((a, b) => a + b, 0);

  for (let t = 1; t <= N; t++) {
    const anoCal = i.anoInicio + t - 1;
    const fatorDeg = (1 - (i.degradacaoAno1 ?? 0)) * Math.pow(1 - i.degradacaoAnual, t - 1);
    const geracao = i.geracaoMensalAno1.map((g) => g * fatorDeg);
    const fatorTarifa = Math.pow(1 + i.reajusteTarifario, t - 1);
    const pctFB = percentualFioB(anoCal, i.enquadramento, i.fioBPos2028);
    const bal = balancoAnual({
      geracao,
      consumo: i.consumoMensal,
      tarifa: i.tarifa,
      pctFioB: pctFB,
      disponibilidadeKwh: i.disponibilidadeKwh,
      simultaneidade: i.simultaneidade,
      creditoInicial: credito,
      fatorTarifa,
    });
    credito = bal.creditoFinal;
    const inf = Math.pow(1 + i.inflacao, t - 1);
    const opex = i.capex * i.opexAnualPct * inf;
    let subs = 0;
    if (i.substituicaoInversor && i.substituicaoInversor.ano === t) subs += i.substituicaoInversor.custo * inf;
    if (i.substituicaoBateria && i.substituicaoBateria.ano === t) subs += i.substituicaoBateria.custo * inf;
    const residual = t === N ? i.capex * i.valorResidualPct : 0;
    const fluxo = bal.totais.economia - opex - subs + residual;
    const df = Math.pow(1 + i.tma, t);
    acumulado += fluxo;
    acumuladoDesc += fluxo / df;
    const gAno = bal.totais.geracao;
    geracaoTotal += gAno;
    pvGeracao += gAno / df;
    pvCustos += (opex + subs - residual) / df;
    flows.push(fluxo);
    linhas.push({
      ano: t,
      anoCalendario: anoCal,
      geracao: gAno,
      pctFioB: pctFB,
      economia: bal.totais.economia,
      opex,
      substituicoes: subs,
      residual,
      fluxo,
      acumulado,
      fluxoDescontado: fluxo / df,
      acumuladoDescontado: acumuladoDesc,
    });
  }

  const vpl = npv(i.tma, flows);
  const tir = irr(flows);
  const tirm = mirr(flows, i.tma, i.tma);
  const pbS = payback(flows);
  const pbD = payback(discountedFlows(i.tma, flows));
  const somaRetornos = flows.slice(1).reduce((a, b) => a + b, 0);
  const roi = (somaRetornos - i.capex) / i.capex;
  const pvEntradas = flows.slice(1).reduce((a, f, k) => a + f / Math.pow(1 + i.tma, k + 1), 0);
  const il = pvEntradas / i.capex;
  const pvBeneficios = linhas.reduce((a, l) => a + (l.economia + l.residual) / Math.pow(1 + i.tma, l.ano), 0);
  const pvCustosTot = i.capex + linhas.reduce((a, l) => a + (l.opex + l.substituicoes) / Math.pow(1 + i.tma, l.ano), 0);
  const bc = pvBeneficios / pvCustosTot;
  const lcoe = pvCustos / pvGeracao;
  const economiaAcumulada = linhas.reduce((a, l) => a + l.economia, 0);
  const co2 = (geracaoTotal / 1000) * i.fatorEmissaoTco2Mwh;

  if (pbS === null) mensagens.push(`Payback simples não atingido no horizonte de ${N} anos.`);
  if (pbD === null) mensagens.push(`Payback descontado não atingido no horizonte de ${N} anos à TMA de ${(i.tma * 100).toFixed(2)} % a.a.`);
  if (tir === null) mensagens.push("TIR inexistente: o fluxo de caixa não muda de sinal.");
  if (vpl < 0) mensagens.push("VPL negativo: o investimento não remunera a TMA informada.");

  memoria.push({ label: "Geração ano 1", formula: "Σ geração mensal do dimensionamento", value: g0, unit: "kWh" });
  memoria.push({ label: "Geração no ano t", formula: "geração ano 1 × (1 − degradação inicial) × (1 − degradação anual)^(t−1)", value: null });
  memoria.push({ label: "Tarifa no ano t", formula: "tarifa × (1 + reajuste)^(t−1)", value: null });
  memoria.push({ label: "Economia no ano t", formula: "Σ (conta sem solar − conta com solar), com créditos acumulados e Fio B do ano-calendário", value: null });
  memoria.push({ label: "OPEX no ano t", formula: "CAPEX × OPEX % × (1 + inflação)^(t−1)", value: null });
  memoria.push({ label: "Fluxo do ano t", formula: "economia − OPEX − substituições + valor residual (último ano)", value: null });
  memoria.push({ label: "VPL", formula: "Σ fluxoₜ ÷ (1 + TMA)^t, t = 0…N", value: vpl, unit: "R$" });
  memoria.push({ label: "TIR", formula: "taxa r tal que Σ fluxoₜ ÷ (1 + r)^t = 0", value: tir });
  memoria.push({ label: "TIRM", formula: "(VF das entradas à TMA ÷ VP das saídas à TMA)^(1/N) − 1", value: tirm });
  memoria.push({ label: "Payback simples", formula: "ano em que o acumulado cruza zero, interpolado linearmente", value: pbS, unit: "anos" });
  memoria.push({ label: "Payback descontado", formula: "idem, com fluxos descontados à TMA", value: pbD, unit: "anos" });
  memoria.push({ label: "ROI", formula: "(Σ fluxos dos anos 1…N − CAPEX) ÷ CAPEX", value: roi });
  memoria.push({ label: "Índice de lucratividade", formula: "VP das entradas ÷ CAPEX", value: il });
  memoria.push({ label: "Relação benefício/custo", formula: "VP (economia + residual) ÷ VP (CAPEX + OPEX + substituições)", value: bc });
  memoria.push({ label: "LCOE", formula: "VP (CAPEX + OPEX + substituições − residual) ÷ VP (geração)", value: lcoe, unit: "R$/kWh" });
  memoria.push({ label: "CO₂ evitado", formula: `geração total (MWh) × ${i.fatorEmissaoTco2Mwh} tCO₂/MWh`, value: co2, unit: "t" });

  return {
    fluxos: linhas,
    paybackSimples: pbS,
    paybackDescontado: pbD,
    tir,
    tirm,
    vpl,
    roi,
    indiceLucratividade: il,
    beneficioCusto: bc,
    lcoe,
    economiaAno1: linhas[0].economia,
    economiaMensalAno1: linhas[0].economia / 12,
    economiaAcumulada,
    geracaoTotal,
    co2EvitadoT: co2,
    mensagens,
    memoria,
  };
}
