import type { Percentual } from "./engine/pricing";
import type { RegraComissao } from "./engine/commissions";

export interface DadosConta {
  titular?: string;
  numeroUc?: string;
  concessionaria?: string;
  endereco?: string;
  grupo?: string;
  subgrupo?: string;
  modalidade?: string;
  tipoLigacao?: string;
  tensao?: string;
  referencia?: string;
  consumoMes?: number;
  historico: number[]; // 12 meses, do mais antigo ao mais recente
  historicoMeses?: string[];
  consumoPonta?: number;
  consumoForaPonta?: number;
  demandaContratada?: number;
  demandaMedida?: number;
  demandaFaturada?: number;
  reativoExcedente?: number;
  te?: number;
  tusd?: number;
  fioB?: number;
  bandeira?: string;
  icms?: number;
  pis?: number;
  cofins?: number;
  cip?: number;
  valorTotal?: number;
  creditos?: number;
  outrosEncargos?: number;
}

export type TipoCampo = "texto" | "numero" | "percentual" | "moeda";
export interface CampoConta {
  chave: keyof DadosConta;
  rotulo: string;
  tipo: TipoCampo;
  unidade?: string;
  essencial?: boolean;
  grupo: "Identificação" | "Classificação tarifária" | "Consumo e demanda" | "Tarifas e tributos";
  opcoes?: string[];
}

export const CAMPOS_CONTA: CampoConta[] = [
  { chave: "titular", rotulo: "Titular", tipo: "texto", essencial: true, grupo: "Identificação" },
  { chave: "numeroUc", rotulo: "Unidade consumidora", tipo: "texto", essencial: true, grupo: "Identificação" },
  { chave: "concessionaria", rotulo: "Concessionária", tipo: "texto", essencial: true, grupo: "Identificação" },
  { chave: "endereco", rotulo: "Endereço", tipo: "texto", grupo: "Identificação" },
  { chave: "referencia", rotulo: "Mês de referência", tipo: "texto", grupo: "Identificação" },
  { chave: "grupo", rotulo: "Grupo tarifário", tipo: "texto", essencial: true, grupo: "Classificação tarifária", opcoes: ["A", "B"] },
  { chave: "subgrupo", rotulo: "Subgrupo", tipo: "texto", grupo: "Classificação tarifária", opcoes: ["B1", "B2", "B3", "B4", "A4", "A3a", "A3", "A2", "A1", "AS"] },
  { chave: "modalidade", rotulo: "Modalidade tarifária", tipo: "texto", grupo: "Classificação tarifária", opcoes: ["Convencional", "Branca", "Verde", "Azul"] },
  { chave: "tipoLigacao", rotulo: "Tipo de ligação", tipo: "texto", essencial: true, grupo: "Classificação tarifária", opcoes: ["monofasico", "bifasico", "trifasico"] },
  { chave: "tensao", rotulo: "Tensão de fornecimento", tipo: "texto", grupo: "Classificação tarifária" },
  { chave: "consumoMes", rotulo: "Consumo do mês", tipo: "numero", unidade: "kWh", essencial: true, grupo: "Consumo e demanda" },
  { chave: "consumoPonta", rotulo: "Consumo ponta", tipo: "numero", unidade: "kWh", grupo: "Consumo e demanda" },
  { chave: "consumoForaPonta", rotulo: "Consumo fora de ponta", tipo: "numero", unidade: "kWh", grupo: "Consumo e demanda" },
  { chave: "demandaContratada", rotulo: "Demanda contratada", tipo: "numero", unidade: "kW", grupo: "Consumo e demanda" },
  { chave: "demandaMedida", rotulo: "Demanda medida", tipo: "numero", unidade: "kW", grupo: "Consumo e demanda" },
  { chave: "demandaFaturada", rotulo: "Demanda faturada", tipo: "numero", unidade: "kW", grupo: "Consumo e demanda" },
  { chave: "reativoExcedente", rotulo: "Energia reativa excedente", tipo: "numero", unidade: "kvarh", grupo: "Consumo e demanda" },
  { chave: "creditos", rotulo: "Créditos de energia existentes", tipo: "numero", unidade: "kWh", grupo: "Consumo e demanda" },
  { chave: "te", rotulo: "Tarifa de energia (TE)", tipo: "moeda", unidade: "R$/kWh", grupo: "Tarifas e tributos" },
  { chave: "tusd", rotulo: "TUSD", tipo: "moeda", unidade: "R$/kWh", grupo: "Tarifas e tributos" },
  { chave: "fioB", rotulo: "TUSD Fio B", tipo: "moeda", unidade: "R$/kWh", grupo: "Tarifas e tributos" },
  { chave: "bandeira", rotulo: "Bandeira tarifária", tipo: "texto", grupo: "Tarifas e tributos", opcoes: ["Verde", "Amarela", "Vermelha 1", "Vermelha 2", "Escassez hídrica"] },
  { chave: "icms", rotulo: "ICMS", tipo: "percentual", unidade: "%", grupo: "Tarifas e tributos" },
  { chave: "pis", rotulo: "PIS", tipo: "percentual", unidade: "%", grupo: "Tarifas e tributos" },
  { chave: "cofins", rotulo: "COFINS", tipo: "percentual", unidade: "%", grupo: "Tarifas e tributos" },
  { chave: "cip", rotulo: "Contribuição de iluminação pública", tipo: "moeda", unidade: "R$", grupo: "Tarifas e tributos" },
  { chave: "outrosEncargos", rotulo: "Outros encargos", tipo: "moeda", unidade: "R$", grupo: "Tarifas e tributos" },
  { chave: "valorTotal", rotulo: "Valor total da fatura", tipo: "moeda", unidade: "R$", essencial: true, grupo: "Tarifas e tributos" },
];

/** Indicadores derivados da conta (determinísticos). */
export function derivadosConta(d: DadosConta) {
  const hist = (d.historico ?? []).filter((v) => Number.isFinite(v) && v > 0);
  const anual = hist.length === 12 ? hist.reduce((a, b) => a + b, 0) : hist.length ? (hist.reduce((a, b) => a + b, 0) / hist.length) * 12 : null;
  const medio = anual != null ? anual / 12 : null;
  const custoEfetivo =
    d.valorTotal && d.consumoMes ? (d.valorTotal - (d.cip ?? 0)) / d.consumoMes : null;
  const tarifaComTributos =
    d.te != null && d.tusd != null
      ? (d.te + d.tusd) / (1 - ((d.icms ?? 0) + (d.pis ?? 0) + (d.cofins ?? 0)))
      : null;
  const fioBComTributos = d.fioB != null ? d.fioB / (1 - ((d.icms ?? 0) + (d.pis ?? 0) + (d.cofins ?? 0))) : null;
  const pendencias: string[] = [];
  for (const c of CAMPOS_CONTA) if (c.essencial && (d[c.chave] == null || d[c.chave] === "")) pendencias.push(c.rotulo);
  if (hist.length < 12) pendencias.push(`Histórico de consumo (${hist.length} de 12 meses)`);
  const inconsistencias: string[] = [];
  if (d.consumoPonta != null && d.consumoForaPonta != null && d.consumoMes != null) {
    if (Math.abs(d.consumoPonta + d.consumoForaPonta - d.consumoMes) > 0.02 * d.consumoMes)
      inconsistencias.push("Ponta + fora de ponta difere do consumo do mês em mais de 2 %.");
  }
  if (d.grupo === "B" && d.demandaContratada) inconsistencias.push("Grupo B normalmente não tem demanda contratada.");
  if (custoEfetivo != null && (custoEfetivo < 0.3 || custoEfetivo > 3)) inconsistencias.push("Custo efetivo do kWh fora da faixa usual (R$ 0,30 a R$ 3,00).");
  if (hist.length) {
    const m = hist.reduce((a, b) => a + b, 0) / hist.length;
    if (hist.some((v) => v > 3 * m || v < m / 3)) inconsistencias.push("Histórico com mês atípico (acima de 3× ou abaixo de 1/3 da média).");
  }
  return { anual, medio, custoEfetivo, tarifaComTributos, fioBComTributos, pendencias, inconsistencias };
}

export interface ConfigComercial {
  percentuais: Percentual[];
  parcelaServicos: number;
  margemDesejada: number;
  margemMinima: number;
  contingencia: number;
  regrasComissao: RegraComissao[];
}

export const CONFIG_COMERCIAL_PADRAO: ConfigComercial = {
  percentuais: [
    { nome: "PIS/COFINS (cumulativo, presumido)", tipo: "tributo", aliquota: 0.0365, base: "receita" },
    { nome: "ISS", tipo: "tributo", aliquota: 0.05, base: "servicos" },
    { nome: "ICMS (venda de mercadoria)", tipo: "tributo", aliquota: 0.0, base: "materiais" },
    { nome: "IRPJ + CSLL (presumido sobre receita)", tipo: "tributo", aliquota: 0.0308, base: "receita" },
    { nome: "Comissão comercial", tipo: "comissao", aliquota: 0.03, base: "receita" },
  ],
  parcelaServicos: 0.3,
  margemDesejada: 0.15,
  margemMinima: 0.08,
  contingencia: 0.03,
  regrasComissao: [{ nome: "Padrão vendedor", tipo: "percentual", base: "bruto", percentual: 0.03, valorFixo: 0 }],
};

export interface PremissasFinanceiras {
  horizonteAnos: number;
  reajusteTarifario: number;
  inflacao: number;
  tma: number;
  degradacaoAnual: number;
  degradacaoAno1: number;
  opexAnualPct: number;
  valorResidualPct: number;
  fioBPos2028: number;
  fatorEmissaoTco2Mwh: number;
  fonteFatorEmissao: string;
  substituicaoInversorAno: number;
  substituicaoInversorPctCapex: number;
}

export const PREMISSAS_PADRAO: PremissasFinanceiras = {
  horizonteAnos: 25,
  reajusteTarifario: 0.06,
  inflacao: 0.045,
  tma: 0.1,
  degradacaoAnual: 0.005,
  degradacaoAno1: 0.02,
  opexAnualPct: 0.01,
  valorResidualPct: 0,
  fioBPos2028: 1,
  fatorEmissaoTco2Mwh: 0.025,
  fonteFatorEmissao:
    "Premissa editável. Referência: fatores médios mensais de emissão do SIN publicados pelo MCTI/SIRENE (jan a abr/2025 entre 0,0215 e 0,0289 tCO₂/MWh). Atualize com o valor anual vigente.",
  substituicaoInversorAno: 12,
  substituicaoInversorPctCapex: 0.12,
};

export const STATUS_TECNICO: Record<string, { nome: string; cor: string }> = {
  preliminar: { nome: "Preliminar", cor: "cinza" },
  em_analise: { nome: "Em análise", cor: "azul" },
  aprovado: { nome: "Aprovado", cor: "verde" },
  reprovado: { nome: "Reprovado", cor: "vermelho" },
};

export const STATUS_COMERCIAL: Record<string, { nome: string; cor: string }> = {
  rascunho: { nome: "Rascunho", cor: "cinza" },
  enviada: { nome: "Enviada", cor: "azul" },
  negociacao: { nome: "Em negociação", cor: "amarelo" },
  aguardando_aprovacao: { nome: "Aguardando aprovação de margem", cor: "laranja" },
  aprovada: { nome: "Venda aprovada", cor: "verde" },
  perdida: { nome: "Perdida", cor: "vermelho" },
};

export const SEGMENTOS = ["residencial", "comercial", "industrial", "rural", "poder_publico"] as const;
export const SEGMENTO_NOME: Record<string, string> = {
  residencial: "Residencial",
  comercial: "Comercial",
  industrial: "Industrial",
  rural: "Rural",
  poder_publico: "Poder público",
};
export const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
