/**
 * Cálculo de comissões comerciais.
 */
import type { DRE } from "./pricing";

export type BaseComissao = "bruto" | "liquido" | "servicos" | "margem_contribuicao" | "lucro";

export const BASES_COMISSAO: Record<BaseComissao, string> = {
  bruto: "Valor bruto da venda",
  liquido: "Valor líquido da venda",
  servicos: "Valor dos serviços",
  margem_contribuicao: "Margem de contribuição",
  lucro: "Lucro do projeto",
};

export interface FaixaComissao {
  /** Limite inferior da faixa na base escolhida (R$). */
  aPartirDe: number;
  percentual: number;
}

export interface RegraComissao {
  nome: string;
  tipo: "percentual" | "fixa";
  base: BaseComissao;
  /** Percentual simples (fração) quando não há faixas. */
  percentual: number;
  valorFixo: number;
  /** Faixas por valor da base: aplica o percentual da maior faixa atingida (não progressivo). */
  faixas?: FaixaComissao[];
  /** Bônus adicional (fração) se a margem líquida do projeto atingir o patamar. */
  bonusMargem?: { margemMinima: number; percentualAdicional: number };
}

export interface Participante {
  nome: string;
  /** Fração da comissão total (comissão compartilhada). Soma deve ser 1. */
  participacao: number;
}

export type StatusComissao =
  | "prevista"
  | "venda_aprovada"
  | "contrato_assinado"
  | "provisionada"
  | "liberada"
  | "parcialmente_paga"
  | "paga"
  | "cancelada";

export const STATUS_COMISSAO: Record<StatusComissao, string> = {
  prevista: "Comissão prevista",
  venda_aprovada: "Venda aprovada",
  contrato_assinado: "Contrato assinado",
  provisionada: "Comissão provisionada",
  liberada: "Comissão liberada",
  parcialmente_paga: "Parcialmente paga",
  paga: "Comissão paga",
  cancelada: "Comissão cancelada",
};

export function valorBase(base: BaseComissao, d: DRE, parcelaServicos: number): number {
  switch (base) {
    case "bruto":
      return d.receitaBruta;
    case "liquido":
      return d.receitaLiquida;
    case "servicos":
      return d.receitaBruta * parcelaServicos;
    case "margem_contribuicao":
      return Math.max(d.margemContribuicao, 0);
    case "lucro":
      return Math.max(d.lucroLiquido, 0);
  }
}

export function calcularComissao(regra: RegraComissao, d: DRE, parcelaServicos: number) {
  const base = valorBase(regra.base, d, parcelaServicos);
  let pct = regra.percentual;
  if (regra.faixas && regra.faixas.length) {
    const ord = [...regra.faixas].sort((a, b) => a.aPartirDe - b.aPartirDe);
    pct = 0;
    for (const f of ord) if (base >= f.aPartirDe) pct = f.percentual;
  }
  if (regra.bonusMargem && d.margemLiquida >= regra.bonusMargem.margemMinima) pct += regra.bonusMargem.percentualAdicional;
  const valor = regra.tipo === "fixa" ? regra.valorFixo : base * pct;
  return { base, percentualAplicado: regra.tipo === "fixa" ? null : pct, valor };
}

export function dividirComissao(valor: number, participantes: Participante[]) {
  const soma = participantes.reduce((a, p) => a + p.participacao, 0);
  if (Math.abs(soma - 1) > 1e-6) throw new Error("A soma das participações da comissão compartilhada deve ser 100 %.");
  return participantes.map((p) => ({ nome: p.nome, valor: valor * p.participacao }));
}

/**
 * Liberação proporcional ao recebimento do cliente.
 * liberado = comissão × (recebido ÷ preço), limitado ao total; descontado o que já foi pago.
 */
export function comissaoLiberada(args: { comissao: number; preco: number; recebido: number; pago: number }) {
  const frac = args.preco > 0 ? Math.min(Math.max(args.recebido / args.preco, 0), 1) : 0;
  const liberadoAcumulado = args.comissao * frac;
  return { fracaoRecebida: frac, liberadoAcumulado, aPagar: Math.max(liberadoAcumulado - args.pago, 0) };
}

/**
 * Estorno em cancelamento/distrato: devolve o que foi pago acima do que a política permite reter.
 * `percentualRetido` é a fração da comissão paga que o vendedor mantém (ex.: 0 = estorno integral).
 */
export function estorno(args: { pago: number; percentualRetido: number }) {
  return Math.max(args.pago * (1 - args.percentualRetido), 0);
}
