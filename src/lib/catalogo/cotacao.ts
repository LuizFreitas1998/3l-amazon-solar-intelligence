/** Comparação do custo do kit entre fornecedores (Aldo Solar × Belenus) para a aba Custos. */
import type { ItemCatalogo, OpcaoEquipamentos } from "./tipos";
import { resumirOrcamento } from "./orcamento";

export interface CotacaoBase {
  fornecedor: string;
  valor: number | null;
}

/** Índice da cotação de menor valor informado (null se nenhuma tem valor). */
export function indiceMenor(cs: CotacaoBase[]): number | null {
  let m: number | null = null;
  cs.forEach((c, i) => {
    if (c.valor !== null && c.valor > 0 && (m === null || c.valor < cs[m].valor!)) m = i;
  });
  return m;
}

export interface CandidatoKit {
  chave: string; // "item:<id>" | "opcao:<id>"
  rotulo: string;
  valor: number | null;
  origem: string;
  consultadoEm?: string;
  precoConfirmado: boolean;
  /** Composição para a proposta (sem preços). */
  itens: { descricao: string; quantidade: number; unidade?: string }[];
}

/**
 * Candidatos de custo do kit de um fornecedor:
 * kits do catálogo (os de potência mais próxima primeiro; diferença acima de 15 % fica indicada) e opções de orçamento salvas com itens desse fornecedor.
 */
export function candidatosKit(fornecedor: string, catalogo: ItemCatalogo[], opcoes: OpcaoEquipamentos[], kwp: number): CandidatoKit[] {
  const kits = catalogo
    .filter((i) => i.fornecedor === fornecedor && i.categoria === "kit")
    .sort((a, b) => Math.abs((a.esp.potenciaWp ?? 0) / 1000 - kwp) - Math.abs((b.esp.potenciaWp ?? 0) / 1000 - kwp) || (a.preco ?? Infinity) - (b.preco ?? Infinity))
    .map<CandidatoKit>((i) => ({
      chave: `item:${i.id}`,
      rotulo: `Kit do catálogo: ${i.descricao}${i.esp.potenciaWp ? ` (${(i.esp.potenciaWp / 1000).toFixed(2).replace(".", ",")} kWp${kwp > 0 && Math.abs(i.esp.potenciaWp / 1000 - kwp) / kwp > 0.15 ? `, ${i.esp.potenciaWp / 1000 > kwp ? "acima" : "abaixo"} do dimensionado` : ""})` : ""}`,
      valor: i.preco,
      origem: `Catálogo ${fornecedor}${i.sku ? `, SKU ${i.sku}` : ""}`,
      consultadoEm: i.consultadoEm,
      precoConfirmado: i.precoStatus === "confirmado",
      itens: [{ descricao: [i.marca, i.descricao].filter(Boolean).join(" "), quantidade: 1, unidade: i.esp.unidade ?? "un" }],
    }));
  const ops = opcoes
    .map((o): CandidatoKit | null => {
      const linhas = o.linhas.filter((l) => l.item.fornecedor === fornecedor);
      if (!linhas.length) return null;
      const r = resumirOrcamento(linhas, { frete: null, impostos: null, outros: null, inclusoNoPreco: true });
      const exclusiva = linhas.length === o.linhas.length;
      return {
        chave: `opcao:${o.id}`,
        rotulo: `Opção de orçamento "${o.nome}"${exclusiva ? "" : ` (só os itens ${fornecedor})`}${r.itensSemPreco.length ? `, ${r.itensSemPreco.length} item(ns) sem preço` : ""}`,
        valor: r.totalEquipamentos > 0 ? r.totalEquipamentos : null,
        origem: `Orçamento "${o.nome}"`,
        consultadoEm: r.consultaMaisAntiga,
        precoConfirmado: r.totalNaoConfirmado === 0 && !r.itensSemPreco.length,
        itens: linhas.map((l) => ({ descricao: [l.item.marca, l.item.descricao].filter((x) => x && !(l.item.descricao ?? "").includes(x)).join(" ") || l.item.descricao, quantidade: l.quantidade, unidade: l.item.esp.unidade ?? "un" })),
      };
    })
    .filter((x): x is CandidatoKit => !!x);
  return [...kits, ...ops];
}
