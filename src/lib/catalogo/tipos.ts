/**
 * Catálogo de equipamentos de fornecedor (ex.: Aldo Solar).
 * Regra: nada é inventado. Campo ausente = "não informado"; preço sem confirmação = "não confirmado".
 */

export type CategoriaCatalogo =
  | "kit"
  | "modulo"
  | "inversor_ongrid"
  | "inversor_offgrid"
  | "inversor_hibrido"
  | "microinversor"
  | "bateria"
  | "conector"
  | "cabo_cc"
  | "cabo_ca"
  | "estrutura"
  | "fixacao"
  | "protecao"
  | "acessorio";

export const CATEGORIAS: [CategoriaCatalogo, string][] = [
  ["kit", "Kits solares completos"],
  ["modulo", "Módulos fotovoltaicos"],
  ["inversor_ongrid", "Inversores On Grid"],
  ["microinversor", "Microinversores"],
  ["inversor_offgrid", "Inversores Off Grid"],
  ["inversor_hibrido", "Inversores híbridos"],
  ["bateria", "Baterias"],
  ["conector", "Conectores e adaptadores"],
  ["cabo_cc", "Cabos solares CC"],
  ["cabo_ca", "Cabos CA"],
  ["estrutura", "Estruturas de fixação"],
  ["fixacao", "Fixadores e componentes de montagem"],
  ["protecao", "Proteções e quadros"],
  ["acessorio", "Acessórios"],
];
export const FORNECEDORES = ["Aldo Solar", "Belenus", "Fotus"] as const;

export const nomeCategoria = (c: CategoriaCatalogo) => CATEGORIAS.find((x) => x[0] === c)?.[1] ?? c;

/** Especificações técnicas conhecidas. Ausente = não informado. */
export interface Especificacoes {
  potenciaWp?: number; // módulo ou kit (Wp)
  areaM2?: number;
  vocV?: number; // tensão de circuito aberto (módulo)
  vmpV?: number; // tensão de máxima potência (módulo)
  iscA?: number; // corrente de curto-circuito (módulo)
  impA?: number;
  coefVocPctC?: number; // coef. de temperatura de Voc (%/°C, negativo)
  potenciaKw?: number; // inversor (CA nominal)
  fases?: 1 | 3;
  tensaoMaxCcV?: number; // inversor: tensão CC máxima
  mpptMinV?: number;
  mpptMaxV?: number;
  nMppt?: number;
  correnteMaxMpptA?: number; // corrente máx. de entrada por MPPT
  tensaoBateriaV?: number; // inversor off grid/híbrido
  capacidadeKwh?: number; // bateria
  tensaoV?: number; // bateria
  secaoMm2?: number; // cabo
  tensaoIsolacaoV?: number; // cabo / proteção
  conector?: string; // ex.: "MC4"
  tipoTelhado?: string; // estrutura: cerâmico, fibrocimento, metálico, laje, solo…
  modulosPorConjunto?: number; // estrutura: módulos atendidos por unidade
  composicao?: string; // kit: conteúdo, ex.: "8x Módulo 585 W; 1x Inversor 5 kW; 1x Estrutura"
  unidade?: string; // un, m, rolo, par…
  metrosPorUnidade?: number; // cabo vendido em rolo
}

export interface ItemCatalogo {
  id: string;
  fornecedor: string; // "Aldo Solar", "Belenus", "Fotus"
  sku?: string;
  marca?: string;
  modelo?: string;
  descricao: string;
  categoria: CategoriaCatalogo;
  esp: Especificacoes;
  /** Preço unitário em R$; null = não informado. */
  preco: number | null;
  /** confirmado: veio da fonte (consulta/arquivo conferido); nao_confirmado: estimado, lido por IA sem conferência ou desatualizado. */
  precoStatus: "confirmado" | "nao_confirmado";
  disponibilidade?: string; // texto livre da fonte (ex.: "Em estoque", "120 un", "Sob consulta")
  estoque?: number;
  condicoes?: string;
  url?: string;
  /** Quando preço e disponibilidade foram obtidos (ISO). */
  consultadoEm: string;
  /** Como o dado chegou: "Planilha aldo.csv", "Print do portal (IA, conferido)", "API Aldo"… */
  origem: string;
}

export interface LinhaOrcamento {
  itemId: string;
  quantidade: number;
  /** Cópia do item no momento da inclusão (preço congelado até nova consulta). */
  item: ItemCatalogo;
  /** Ajuste manual autorizado do preço unitário (mantém histórico). */
  precoManual?: number;
  motivoAjuste?: string;
}

export interface EncargosOrcamento {
  frete: number | null; // null = não confirmado
  impostos: number | null;
  outros: number | null;
  inclusoNoPreco: boolean; // frete/impostos já incluídos no preço dos itens
}

export interface EventoHistorico {
  em: string;
  usuario: string; // id opaco
  acao: string;
}

export interface OpcaoEquipamentos {
  id: string;
  nome: string;
  propostaId?: string;
  linhas: LinhaOrcamento[];
  encargos: EncargosOrcamento;
  historico: EventoHistorico[];
  criadoEm: string;
  atualizadoEm: string;
}
