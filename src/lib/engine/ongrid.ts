/**
 * Dimensionamento On Grid e balanço energético mensal com compensação (Lei 14.300/2022).
 * Motor determinístico. Toda premissa é parâmetro de entrada e aparece na memória de cálculo.
 */
import type { CalcStep } from "./finance";

export const DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export type TipoLigacao = "monofasico" | "bifasico" | "trifasico";

/** Custo de disponibilidade em kWh (REN ANEEL 1.000/2021, art. 291). */
export const DISPONIBILIDADE_KWH: Record<TipoLigacao, number> = {
  monofasico: 30,
  bifasico: 50,
  trifasico: 100,
};

export interface Perdas {
  temperatura: number;
  sujeira: number;
  sombreamento: number;
  cabeamento: number;
  inversor: number;
  mismatch: number;
  indisponibilidade: number;
}

export const PERDAS_PADRAO: Perdas = {
  temperatura: 0.1,
  sujeira: 0.03,
  sombreamento: 0,
  cabeamento: 0.02,
  inversor: 0.03,
  mismatch: 0.02,
  indisponibilidade: 0.01,
};

export type Enquadramento = "GD1" | "GD2";

/**
 * Percentual da TUSD Fio B pago sobre a energia compensada (Lei 14.300/2022, art. 27),
 * para unidades com protocolo após 07/01/2023 (GD II). A partir de 2029 a regra depende
 * de valoração da ANEEL: usamos o parâmetro `fioBPos2028` como premissa explícita.
 * GD I (protocolo até 07/01/2023) fica isenta até 31/12/2045.
 */
export function percentualFioB(ano: number, enq: Enquadramento, fioBPos2028 = 1): number {
  if (enq === "GD1") return ano <= 2045 ? 0 : fioBPos2028;
  if (ano <= 2022) return 0;
  const tabela: Record<number, number> = { 2023: 0.15, 2024: 0.3, 2025: 0.45, 2026: 0.6, 2027: 0.75, 2028: 0.9 };
  return tabela[ano] ?? fioBPos2028;
}

export function performanceRatio(p: Perdas): number {
  return (
    (1 - p.temperatura) *
    (1 - p.sujeira) *
    (1 - p.sombreamento) *
    (1 - p.cabeamento) *
    (1 - p.inversor) *
    (1 - p.mismatch) *
    (1 - p.indisponibilidade)
  );
}

export interface Tarifa {
  /** Tarifa cheia (TE + TUSD) com tributos, R$/kWh. */
  tarifaKwh: number;
  /** Componente TUSD Fio B com tributos, R$/kWh. */
  fioBKwh: number;
  /** Contribuição de iluminação pública, R$/mês. */
  cip: number;
}

export interface OnGridInput {
  consumoMensal: number[]; // 12 valores, kWh
  hsp: number[]; // 12 valores, kWh/m²/dia no plano dos módulos
  perdas: Perdas;
  percentualCompensacao: number; // 1 = 100 %
  tipoLigacao: TipoLigacao;
  descontarDisponibilidade: boolean;
  modulo: { potenciaWp: number; areaM2: number };
  inversor: { potenciaKw: number };
  relacaoDcAcAlvo: number;
  fatorOcupacaoArea: number; // área total / área de módulos
  simultaneidade: number; // fração da geração consumida instantaneamente
  tarifa: Tarifa;
  enquadramento: Enquadramento;
  anoInicio: number;
  fioBPos2028?: number;
  /** Kit escolhido: quantidades de módulos e inversores vêm do kit em vez do cálculo. */
  quantidadesFixas?: { modulos: number; inversores: number; origem: string };
}

export interface BalancoMes {
  mes: string;
  consumo: number;
  geracao: number;
  autoconsumo: number;
  injetada: number;
  importada: number;
  compensada: number;
  creditoFinal: number;
  faturavel: number;
  contaSemSolar: number;
  contaComSolar: number;
  economia: number;
}

export interface BalancoAno {
  meses: BalancoMes[];
  creditoFinal: number;
  totais: Omit<BalancoMes, "mes" | "creditoFinal">;
}

/**
 * Balanço energético mensal com créditos acumulados.
 * Premissas: a parcela faturável mínima é o custo de disponibilidade; a energia compensada
 * paga a fração vigente do Fio B; a CIP é mantida. Validade de créditos (60 meses) não é
 * atingida dentro de um ano e é ignorada aqui.
 */
export function balancoAnual(args: {
  geracao: number[];
  consumo: number[];
  tarifa: Tarifa;
  pctFioB: number;
  disponibilidadeKwh: number;
  simultaneidade: number;
  creditoInicial?: number;
  fatorTarifa?: number; // reajuste acumulado aplicado às tarifas
}): BalancoAno {
  const f = args.fatorTarifa ?? 1;
  const T = args.tarifa.tarifaKwh * f;
  const FB = args.tarifa.fioBKwh * f;
  const cip = args.tarifa.cip * f;
  const D = args.disponibilidadeKwh;
  let credito = args.creditoInicial ?? 0;
  const meses: BalancoMes[] = [];
  for (let m = 0; m < 12; m++) {
    const C = args.consumo[m];
    const G = args.geracao[m];
    const autoconsumo = Math.min(G * args.simultaneidade, C);
    const injetada = G - autoconsumo;
    const importada = C - autoconsumo;
    const disponivel = credito + injetada;
    const compensavelMax = Math.max(importada - D, 0);
    const compensada = Math.min(disponivel, compensavelMax);
    credito = disponivel - compensada;
    const faturavel = Math.max(importada - compensada, D);
    const contaSem = Math.max(C, D) * T + cip;
    const contaCom = faturavel * T + compensada * FB * args.pctFioB + cip;
    meses.push({
      mes: MESES[m],
      consumo: C,
      geracao: G,
      autoconsumo,
      injetada,
      importada,
      compensada,
      creditoFinal: credito,
      faturavel,
      contaSemSolar: contaSem,
      contaComSolar: contaCom,
      economia: contaSem - contaCom,
    });
  }
  const sum = (k: keyof BalancoMes) => meses.reduce((a, r) => a + (r[k] as number), 0);
  return {
    meses,
    creditoFinal: credito,
    totais: {
      consumo: sum("consumo"),
      geracao: sum("geracao"),
      autoconsumo: sum("autoconsumo"),
      injetada: sum("injetada"),
      importada: sum("importada"),
      compensada: sum("compensada"),
      faturavel: sum("faturavel"),
      contaSemSolar: sum("contaSemSolar"),
      contaComSolar: sum("contaComSolar"),
      economia: sum("economia"),
    },
  };
}

export interface OnGridResult {
  pr: number;
  consumoMedioMensal: number;
  consumoAnual: number;
  energiaAlvoAnual: number;
  kwpReferencia: number;
  kwpNecessario: number;
  numeroModulos: number;
  kwpInstalado: number;
  numeroInversores: number;
  potenciaAcKw: number;
  relacaoDcAc: number;
  geracaoMensal: number[];
  geracaoAnual: number;
  produtividade: number; // kWh/kWp/ano
  areaNecessaria: number;
  disponibilidadeKwh: number;
  pctFioBAno1: number;
  balanco: BalancoAno;
  economiaMensalMedia: number;
  contaResidualMedia: number;
  alertas: string[];
  memoria: CalcStep[];
}

export function validarOnGrid(i: OnGridInput): string[] {
  const e: string[] = [];
  if (i.consumoMensal.length !== 12) e.push("Informe 12 meses de consumo.");
  if (i.hsp.length !== 12) e.push("Informe 12 valores de HSP.");
  if (i.consumoMensal.some((c) => !(c >= 0))) e.push("Consumo mensal inválido.");
  if (i.hsp.some((h) => !(h > 0 && h < 12))) e.push("HSP deve estar entre 0 e 12 kWh/m²/dia.");
  if (!(i.modulo.potenciaWp > 0)) e.push("Potência do módulo inválida.");
  if (!(i.inversor.potenciaKw > 0)) e.push("Potência do inversor inválida.");
  if (!(i.percentualCompensacao > 0 && i.percentualCompensacao <= 1.5)) e.push("Percentual de compensação deve estar entre 1 % e 150 %.");
  if (!(i.simultaneidade >= 0 && i.simultaneidade <= 1)) e.push("Simultaneidade deve estar entre 0 e 100 %.");
  return e;
}

export function dimensionarOnGrid(i: OnGridInput): OnGridResult {
  const erros = validarOnGrid(i);
  if (erros.length) throw new Error(erros.join(" "));
  const memoria: CalcStep[] = [];
  const alertas: string[] = [];
  const pr = performanceRatio(i.perdas);
  memoria.push({
    label: "Performance Ratio (PR)",
    formula: "PR = Π(1 − perda) = (1−temp)(1−sujeira)(1−sombra)(1−cabos)(1−inversor)(1−mismatch)(1−indisp.)",
    value: pr,
  });

  const consumoAnual = i.consumoMensal.reduce((a, b) => a + b, 0);
  const consumoMedio = consumoAnual / 12;
  const D = DISPONIBILIDADE_KWH[i.tipoLigacao];
  memoria.push({ label: "Consumo anual", formula: "Σ consumo mensal", value: consumoAnual, unit: "kWh" });
  memoria.push({ label: "Consumo médio mensal", formula: "consumo anual ÷ 12", value: consumoMedio, unit: "kWh" });

  const baseCompensavel = i.descontarDisponibilidade
    ? i.consumoMensal.reduce((a, c) => a + Math.max(c - D, 0), 0)
    : consumoAnual;
  const energiaAlvo = baseCompensavel * i.percentualCompensacao;
  memoria.push({
    label: "Energia anual a gerar",
    formula: i.descontarDisponibilidade
      ? `Σ max(consumo − ${D} kWh de disponibilidade, 0) × ${(i.percentualCompensacao * 100).toFixed(0)} %`
      : `consumo anual × ${(i.percentualCompensacao * 100).toFixed(0)} %`,
    value: energiaAlvo,
    unit: "kWh",
  });

  const hspMedio = i.hsp.reduce((a, b) => a + b, 0) / 12;
  const kwpRef = energiaAlvo / 12 / (hspMedio * 30 * pr);
  memoria.push({
    label: "Potência de referência",
    formula: "kWp = energia mensal desejada ÷ (HSP médio × 30 dias × PR)",
    value: kwpRef,
    unit: "kWp",
  });

  const fatorGeracao = i.hsp.reduce((a, h, m) => a + h * DIAS_MES[m], 0) * pr; // kWh/kWp/ano
  const kwpNecessario = energiaAlvo / fatorGeracao;
  memoria.push({
    label: "Potência necessária (sazonal)",
    formula: "kWp = energia anual a gerar ÷ Σ(HSPₘ × diasₘ × PR)",
    value: kwpNecessario,
    unit: "kWp",
  });

  const fixo = i.quantidadesFixas;
  const numeroModulos = fixo ? fixo.modulos : Math.max(1, Math.ceil((kwpNecessario * 1000) / i.modulo.potenciaWp));
  const kwpInstalado = (numeroModulos * i.modulo.potenciaWp) / 1000;
  memoria.push({
    label: "Quantidade de módulos",
    formula: fixo ? `do kit (${fixo.origem})` : `⌈kWp necessário × 1000 ÷ ${i.modulo.potenciaWp} Wp⌉`,
    value: numeroModulos,
    unit: "un",
  });
  if (fixo && kwpNecessario > 0) {
    const dif = (kwpInstalado - kwpNecessario) / kwpNecessario;
    if (dif < -0.05) alertas.push(`O kit tem ${kwpInstalado.toFixed(2)} kWp e o consumo pede ${kwpNecessario.toFixed(2)} kWp (${(dif * 100).toFixed(0)} %): a geração não cobre todo o consumo.`);
    else if (dif > 0.15) alertas.push(`O kit tem ${kwpInstalado.toFixed(2)} kWp, ${(dif * 100).toFixed(0)} % acima dos ${kwpNecessario.toFixed(2)} kWp que o consumo pede.`);
  }
  memoria.push({ label: "Potência instalada", formula: "módulos × Wp ÷ 1000", value: kwpInstalado, unit: "kWp" });

  const numeroInversores = fixo ? Math.max(1, fixo.inversores) : Math.max(1, Math.ceil(kwpInstalado / (i.relacaoDcAcAlvo * i.inversor.potenciaKw)));
  const potenciaAc = numeroInversores * i.inversor.potenciaKw;
  const dcac = kwpInstalado / potenciaAc;
  memoria.push({
    label: "Quantidade de inversores",
    formula: fixo ? `do kit (${fixo.origem})` : `⌈kWp instalado ÷ (DC/AC alvo ${i.relacaoDcAcAlvo} × ${i.inversor.potenciaKw} kW)⌉`,
    value: numeroInversores,
    unit: "un",
  });
  memoria.push({ label: "Relação DC/AC", formula: "kWp instalado ÷ potência AC total", value: dcac });
  if (dcac > 1.35) alertas.push(`Relação DC/AC de ${dcac.toFixed(2)} acima de 1,35: verificar clipping e limites do inversor.`);
  if (dcac < 0.8) alertas.push(`Relação DC/AC de ${dcac.toFixed(2)} abaixo de 0,80: inversor superdimensionado.`);

  const geracaoMensal = i.hsp.map((h, m) => kwpInstalado * h * DIAS_MES[m] * pr);
  const geracaoAnual = geracaoMensal.reduce((a, b) => a + b, 0);
  memoria.push({ label: "Geração mensal", formula: "kWp instalado × HSPₘ × diasₘ × PR", value: "ver tabela" });
  memoria.push({ label: "Geração anual estimada", formula: "Σ geração mensal", value: geracaoAnual, unit: "kWh" });
  const produtividade = geracaoAnual / kwpInstalado;
  memoria.push({ label: "Produtividade específica", formula: "geração anual ÷ kWp instalado", value: produtividade, unit: "kWh/kWp" });

  const area = i.modulo.areaM2 > 0 ? numeroModulos * i.modulo.areaM2 * i.fatorOcupacaoArea : 0;
  memoria.push({
    label: "Área necessária",
    formula: i.modulo.areaM2 > 0 ? `módulos × ${i.modulo.areaM2} m² × fator de ocupação ${i.fatorOcupacaoArea}` : "área do módulo não informada (o kit não traz)",
    value: i.modulo.areaM2 > 0 ? area : null,
    unit: "m²",
  });

  const pctFioB = percentualFioB(i.anoInicio, i.enquadramento, i.fioBPos2028);
  memoria.push({
    label: "Fio B pago sobre energia compensada (ano 1)",
    formula: `Lei 14.300/2022 art. 27, ${i.enquadramento}, ano ${i.anoInicio}`,
    value: pctFioB,
  });

  const balanco = balancoAnual({
    geracao: geracaoMensal,
    consumo: i.consumoMensal,
    tarifa: i.tarifa,
    pctFioB,
    disponibilidadeKwh: D,
    simultaneidade: i.simultaneidade,
  });
  memoria.push({
    label: "Economia anual (ano 1)",
    formula: "Σ (conta sem solar − conta com solar); conta com solar = max(importada − compensada, disponibilidade) × tarifa + compensada × Fio B × % + CIP",
    value: balanco.totais.economia,
    unit: "R$",
  });

  if (i.simultaneidade > 0.7) alertas.push("Simultaneidade acima de 70 % é incomum sem curva de carga medida.");

  return {
    pr,
    consumoMedioMensal: consumoMedio,
    consumoAnual,
    energiaAlvoAnual: energiaAlvo,
    kwpReferencia: kwpRef,
    kwpNecessario,
    numeroModulos,
    kwpInstalado,
    numeroInversores,
    potenciaAcKw: potenciaAc,
    relacaoDcAc: dcac,
    geracaoMensal,
    geracaoAnual,
    produtividade,
    areaNecessaria: area,
    disponibilidadeKwh: D,
    pctFioBAno1: pctFioB,
    balanco,
    economiaMensalMedia: balanco.totais.economia / 12,
    contaResidualMedia: balanco.totais.contaComSolar / 12,
    alertas,
    memoria,
  };
}
