import { CATEGORIAS, type CategoriaCatalogo, type EncargosOrcamento, type ItemCatalogo, type LinhaOrcamento, type OpcaoEquipamentos } from "./tipos";

export const precoLinha = (l: LinhaOrcamento): number | null => (l.precoManual !== undefined ? l.precoManual : l.item.preco);

export interface ResumoOrcamento {
  porCategoria: { categoria: CategoriaCatalogo; nome: string; subtotal: number; itens: number; semPreco: number }[];
  porFornecedor: { fornecedor: string; subtotal: number; itens: number; semPreco: number; consultaMaisAntiga: string }[];
  /** Soma só dos itens com preço (confirmado, não confirmado ou ajustado). */
  totalEquipamentos: number;
  /** Parte do total que vem de preço não confirmado ou ajuste manual. */
  totalNaoConfirmado: number;
  itensSemPreco: LinhaOrcamento[];
  encargosConfirmados: number;
  encargosPendentes: string[];
  totalGeral: number;
  /** Data da consulta mais antiga entre os itens (validade do orçamento). */
  consultaMaisAntiga?: string;
  potenciaModulosWp: number;
  potenciaInversoresKw: number;
}

export function resumirOrcamento(linhas: LinhaOrcamento[], encargos: EncargosOrcamento): ResumoOrcamento {
  const mapa = new Map<CategoriaCatalogo, { subtotal: number; itens: number; semPreco: number }>();
  const forn = new Map<string, { subtotal: number; itens: number; semPreco: number; consultaMaisAntiga: string }>();
  let total = 0;
  let naoConf = 0;
  const semPreco: LinhaOrcamento[] = [];
  let antiga: string | undefined;
  let wp = 0;
  let kw = 0;
  for (const l of linhas) {
    const c = mapa.get(l.item.categoria) ?? { subtotal: 0, itens: 0, semPreco: 0 };
    c.itens += 1;
    const p = precoLinha(l);
    const f = forn.get(l.item.fornecedor) ?? { subtotal: 0, itens: 0, semPreco: 0, consultaMaisAntiga: l.item.consultadoEm };
    f.itens += 1;
    if (p === null) f.semPreco += 1;
    else f.subtotal += p * l.quantidade;
    if (l.item.consultadoEm < f.consultaMaisAntiga) f.consultaMaisAntiga = l.item.consultadoEm;
    forn.set(l.item.fornecedor, f);
    if (p === null) {
      c.semPreco += 1;
      semPreco.push(l);
    } else {
      const v = p * l.quantidade;
      c.subtotal += v;
      total += v;
      if (l.precoManual !== undefined || l.item.precoStatus !== "confirmado") naoConf += v;
    }
    mapa.set(l.item.categoria, c);
    if (!antiga || l.item.consultadoEm < antiga) antiga = l.item.consultadoEm;
    if (l.item.categoria === "modulo") wp += (l.item.esp.potenciaWp ?? 0) * l.quantidade;
    if (l.item.categoria === "kit") wp += (l.item.esp.potenciaWp ?? 0) * l.quantidade;
    if (/inversor/.test(l.item.categoria) || l.item.categoria === "microinversor") kw += (l.item.esp.potenciaKw ?? 0) * l.quantidade;
  }
  const pend: string[] = [];
  let enc = 0;
  if (!encargos.inclusoNoPreco) {
    for (const [k, nome] of [["frete", "Frete"], ["impostos", "Impostos"]] as const) {
      if (encargos[k] === null) pend.push(nome);
      else enc += encargos[k]!;
    }
  }
  if (encargos.outros !== null) enc += encargos.outros;
  return {
    porCategoria: CATEGORIAS.filter(([c]) => mapa.has(c)).map(([c, nome]) => ({ categoria: c, nome, ...mapa.get(c)! })),
    porFornecedor: [...forn.entries()].map(([fornecedor, v]) => ({ fornecedor, ...v })).sort((a, b) => a.fornecedor.localeCompare(b.fornecedor)),
    totalEquipamentos: total,
    totalNaoConfirmado: naoConf,
    itensSemPreco: semPreco,
    encargosConfirmados: enc,
    encargosPendentes: pend,
    totalGeral: total + enc,
    consultaMaisAntiga: antiga,
    potenciaModulosWp: wp,
    potenciaInversoresKw: kw,
  };
}

export function opcaoVazia(id: string, nome: string, agora: string, usuario: string): OpcaoEquipamentos {
  return {
    id,
    nome,
    linhas: [],
    encargos: { frete: null, impostos: null, outros: null, inclusoNoPreco: false },
    historico: [{ em: agora, usuario, acao: "Opção criada" }],
    criadoEm: agora,
    atualizadoEm: agora,
  };
}

const LIMITE_HIST = 200;
/** Acrescenta evento ao histórico (mantém os últimos 200). */
export function registrar(op: OpcaoEquipamentos, usuario: string, acao: string, agora: string): OpcaoEquipamentos {
  return { ...op, atualizadoEm: agora, historico: [...op.historico, { em: agora, usuario, acao }].slice(-LIMITE_HIST) };
}

/** Atualiza as linhas com os itens de uma nova consulta (mesmo SKU/fornecedor ou mesmo id). */
export function atualizarPrecos(op: OpcaoEquipamentos, catalogo: ItemCatalogo[]): { opcao: OpcaoEquipamentos; mudancas: string[] } {
  const porSku = new Map(catalogo.filter((i) => i.sku).map((i) => [`${i.fornecedor}|${i.sku}`, i]));
  const porId = new Map(catalogo.map((i) => [i.id, i]));
  const mudancas: string[] = [];
  const linhas = op.linhas.map((l) => {
    const novo = (l.item.sku && porSku.get(`${l.item.fornecedor}|${l.item.sku}`)) || porId.get(l.itemId);
    if (!novo || novo.consultadoEm <= l.item.consultadoEm) return l;
    if (novo.preco !== l.item.preco) mudancas.push(`${l.item.descricao}: ${l.item.preco ?? "não informado"} → ${novo.preco ?? "não informado"}`);
    return { ...l, itemId: novo.id, item: novo };
  });
  return { opcao: { ...op, linhas }, mudancas };
}
