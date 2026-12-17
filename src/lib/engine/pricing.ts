/**
 * Composição de custos e motor de precificação.
 *
 * Cada percentual (tributo, comissão, taxa de cartão, custo financeiro) tem uma base de incidência:
 *  - "receita": preço de venda total (cálculo "por dentro").
 *  - "servicos": parcela do preço faturada como serviço (ex.: ISS).
 *  - "materiais": parcela do preço faturada como material/equipamento (ex.: ICMS na venda de mercadoria).
 *  - "lucro": lucro antes dos tributos sobre o lucro (ex.: IRPJ/CSLL no lucro real).
 * Assim nenhum tributo é aplicado indiscriminadamente sobre o faturamento total.
 */
import type { CalcStep } from "./finance";

export type CategoriaCusto =
  | "kit"
  | "materiais_ac"
  | "materiais_dc"
  | "engenharia"
  | "execucao"
  | "frete"
  | "seguros"
  | "administrativo"
  | "indireto"
  | "garantia"
  | "financeiro";

export const CATEGORIAS: Record<CategoriaCusto, { nome: string; tipo: "direto" | "indireto" }> = {
  kit: { nome: "Kit solar", tipo: "direto" },
  materiais_ac: { nome: "Materiais AC", tipo: "direto" },
  materiais_dc: { nome: "Materiais DC adicionais", tipo: "direto" },
  engenharia: { nome: "Engenharia e projeto", tipo: "direto" },
  execucao: { nome: "Execução e instalação", tipo: "direto" },
  frete: { nome: "Frete", tipo: "direto" },
  seguros: { nome: "Seguros", tipo: "indireto" },
  administrativo: { nome: "Despesas administrativas", tipo: "indireto" },
  indireto: { nome: "Custos indiretos", tipo: "indireto" },
  garantia: { nome: "Reserva de garantia", tipo: "indireto" },
  financeiro: { nome: "Custos financeiros", tipo: "indireto" },
};

export interface ItemCusto {
  categoria: CategoriaCusto;
  descricao: string;
  quantidade: number;
  unidade: string;
  custoUnitario: number;
}

/** Nome de cada base de incidência para telas e PDFs. */
export const ROTULO_BASE: Record<string, string> = { receita: "Receita total", servicos: "Parcela de serviços", materiais: "Parcela de materiais", lucro: "Lucro" };

export type BaseIncidencia = "receita" | "servicos" | "materiais" | "lucro";

export interface Percentual {
  nome: string;
  tipo: "tributo" | "comissao" | "cartao" | "financeiro";
  aliquota: number; // fração
  base: BaseIncidencia;
}

export interface PrecificacaoInput {
  itens: ItemCusto[];
  /** Contingência sobre o custo direto (fração). */
  contingencia: number;
  percentuais: Percentual[];
  /** Fração do preço faturada como serviço (o restante como material). */
  parcelaServicos: number;
  /** Margem líquida desejada sobre o preço (fração). */
  margemDesejada: number;
  /** Margem líquida mínima definida pela diretoria (fração). */
  margemMinima: number;
  /** Comissões em valor fixo (R$). */
  comissoesFixas: number;
  /** Preço negociado, se já houver. */
  precoNegociado?: number;
  kwp?: number;
}

export interface DRE {
  receitaBruta: number;
  deducoes: number;
  receitaLiquida: number;
  custoDireto: number;
  comissoes: number;
  outrosVariaveis: number;
  margemContribuicao: number;
  custoIndireto: number;
  lucroAntesTributosLucro: number;
  tributosLucro: number;
  lucroLiquido: number;
  margemBruta: number;
  margemContribuicaoPct: number;
  margemLiquida: number;
  markup: number;
}

export interface PrecificacaoResult {
  custoPorCategoria: { categoria: CategoriaCusto; nome: string; tipo: string; valor: number }[];
  custoDireto: number;
  contingencia: number;
  custoIndireto: number;
  custoTotal: number;
  aliquotaEfetivaReceita: number;
  aliquotaLucro: number;
  precoMinimo: number;
  precoRecomendado: number;
  precoFinal: number;
  dre: DRE;
  dreRecomendado: DRE;
  custoPorKwp: number | null;
  precoPorKwp: number | null;
  descontoSobreRecomendado: number;
  alertas: string[];
  memoria: CalcStep[];
}

function aliquotaEfetiva(p: Percentual, parcelaServicos: number): number {
  if (p.base === "receita") return p.aliquota;
  if (p.base === "servicos") return p.aliquota * parcelaServicos;
  if (p.base === "materiais") return p.aliquota * (1 - parcelaServicos);
  return 0;
}

/** Demonstração de resultado para um preço qualquer. */
export function dre(preco: number, i: PrecificacaoInput, custos: { direto: number; indireto: number }): DRE {
  const efetiva = (tipo: Percentual["tipo"]) =>
    i.percentuais.filter((p) => p.tipo === tipo).reduce((a, p) => a + aliquotaEfetiva(p, i.parcelaServicos), 0);
  const deducoes = preco * efetiva("tributo");
  const receitaLiquida = preco - deducoes;
  const comissoes = preco * efetiva("comissao") + i.comissoesFixas;
  const outros = preco * (efetiva("cartao") + efetiva("financeiro"));
  const mc = receitaLiquida - custos.direto - comissoes - outros;
  const lair = mc - custos.indireto;
  const aliqLucro = i.percentuais.filter((p) => p.base === "lucro").reduce((a, p) => a + p.aliquota, 0);
  const tribLucro = Math.max(lair, 0) * aliqLucro;
  const ll = lair - tribLucro;
  return {
    receitaBruta: preco,
    deducoes,
    receitaLiquida,
    custoDireto: custos.direto,
    comissoes,
    outrosVariaveis: outros,
    margemContribuicao: mc,
    custoIndireto: custos.indireto,
    lucroAntesTributosLucro: lair,
    tributosLucro: tribLucro,
    lucroLiquido: ll,
    margemBruta: preco > 0 ? (receitaLiquida - custos.direto) / preco : 0,
    margemContribuicaoPct: preco > 0 ? mc / preco : 0,
    margemLiquida: preco > 0 ? ll / preco : 0,
    markup: custos.direto + custos.indireto > 0 ? preco / (custos.direto + custos.indireto) : 0,
  };
}

/**
 * Preço que entrega a margem líquida m.
 * Com R = soma das alíquotas efetivas sobre a receita e t = alíquota sobre o lucro:
 *   (1 − t) × (P × (1 − R) − C) = m × P   ⇒   P = (1 − t) × C ÷ ((1 − t)(1 − R) − m)
 * Com t = 0 recai na fórmula clássica P = C ÷ (1 − R − m).
 */
export function precoParaMargem(C: number, R: number, t: number, m: number): number {
  const den = (1 - t) * (1 - R) - m;
  if (den <= 0) throw new Error("Soma de tributos, comissões e margem atinge ou ultrapassa 100 % do preço: preço indeterminado.");
  return ((1 - t) * C) / den;
}

export function precificar(i: PrecificacaoInput): PrecificacaoResult {
  const memoria: CalcStep[] = [];
  const alertas: string[] = [];
  const porCat = new Map<CategoriaCusto, number>();
  for (const it of i.itens) {
    porCat.set(it.categoria, (porCat.get(it.categoria) ?? 0) + it.quantidade * it.custoUnitario);
  }
  const custoPorCategoria = (Object.keys(CATEGORIAS) as CategoriaCusto[])
    .filter((c) => porCat.has(c))
    .map((c) => ({ categoria: c, nome: CATEGORIAS[c].nome, tipo: CATEGORIAS[c].tipo, valor: porCat.get(c)! }));
  const diretoBase = custoPorCategoria.filter((c) => c.tipo === "direto").reduce((a, c) => a + c.valor, 0);
  const contingencia = diretoBase * i.contingencia;
  const custoDireto = diretoBase + contingencia;
  const custoIndireto = custoPorCategoria.filter((c) => c.tipo === "indireto").reduce((a, c) => a + c.valor, 0);
  const custoTotal = custoDireto + custoIndireto;
  memoria.push({ label: "Custo direto", formula: `Σ itens diretos + contingência de ${(i.contingencia * 100).toFixed(1)} %`, value: custoDireto, unit: "R$" });
  memoria.push({ label: "Custo indireto", formula: "Σ itens indiretos", value: custoIndireto, unit: "R$" });

  const R = i.percentuais.reduce((a, p) => a + aliquotaEfetiva(p, i.parcelaServicos), 0);
  const t = i.percentuais.filter((p) => p.base === "lucro").reduce((a, p) => a + p.aliquota, 0);
  for (const p of i.percentuais) {
    memoria.push({
      label: `${p.nome} (${p.base})`,
      formula:
        p.base === "lucro"
          ? `${(p.aliquota * 100).toFixed(2)} % sobre o lucro antes dos tributos sobre o lucro`
          : p.base === "receita"
            ? `${(p.aliquota * 100).toFixed(2)} % sobre o preço`
            : `${(p.aliquota * 100).toFixed(2)} % × parcela de ${p.base} ${(((p.base === "servicos" ? i.parcelaServicos : 1 - i.parcelaServicos)) * 100).toFixed(0)} %`,
      value: p.base === "lucro" ? p.aliquota : aliquotaEfetiva(p, i.parcelaServicos),
    });
  }
  const C = custoTotal + i.comissoesFixas;
  memoria.push({
    label: "Fórmula de preço",
    formula: t > 0 ? "P = (1 − t) × C ÷ ((1 − t)(1 − R) − m)" : "P = C ÷ (1 − R − m)",
    value: `R = ${(R * 100).toFixed(2)} %, t = ${(t * 100).toFixed(2)} %`,
  });
  const precoRecomendado = precoParaMargem(C, R, t, i.margemDesejada);
  const precoMinimo = precoParaMargem(C, R, t, i.margemMinima);
  memoria.push({ label: "Preço recomendado", formula: `margem líquida ${(i.margemDesejada * 100).toFixed(1)} %`, value: precoRecomendado, unit: "R$" });
  memoria.push({ label: "Preço mínimo", formula: `margem mínima da diretoria ${(i.margemMinima * 100).toFixed(1)} %`, value: precoMinimo, unit: "R$" });

  const precoFinal = i.precoNegociado && i.precoNegociado > 0 ? i.precoNegociado : precoRecomendado;
  const custos = { direto: custoDireto, indireto: custoIndireto };
  const d = dre(precoFinal, i, custos);
  const dRec = dre(precoRecomendado, i, custos);
  if (precoFinal < precoMinimo - 0.005)
    alertas.push(
      `Preço negociado abaixo do mínimo: margem líquida de ${(d.margemLiquida * 100).toFixed(1)} % contra mínimo de ${(i.margemMinima * 100).toFixed(1)} %. Requer aprovação da diretoria.`,
    );
  if (d.lucroLiquido < 0) alertas.push("Projeto com prejuízo estimado.");

  return {
    custoPorCategoria,
    custoDireto,
    contingencia,
    custoIndireto,
    custoTotal,
    aliquotaEfetivaReceita: R,
    aliquotaLucro: t,
    precoMinimo,
    precoRecomendado,
    precoFinal,
    dre: d,
    dreRecomendado: dRec,
    custoPorKwp: i.kwp ? custoTotal / i.kwp : null,
    precoPorKwp: i.kwp ? precoFinal / i.kwp : null,
    descontoSobreRecomendado: precoRecomendado > 0 ? 1 - precoFinal / precoRecomendado : 0,
    alertas,
    memoria,
  };
}
