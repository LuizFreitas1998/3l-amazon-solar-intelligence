/**
 * Importação de catálogo a partir de planilha (CSV) ou de dados extraídos de print/PDF.
 * Não completa nada por conta própria: só converte o que a fonte trouxe.
 */
import type { CategoriaCatalogo, Especificacoes, ItemCatalogo } from "./tipos";

/** Número no formato brasileiro ou internacional ("1.234,56", "1234.56", "R$ 9.500,00", "550 W"). */
export function numeroBR(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  let s = v.replace(/[^\d,.-]/g, "");
  if (!s || !/\d/.test(s)) return undefined;
  const virg = s.lastIndexOf(",");
  const pto = s.lastIndexOf(".");
  if (virg > pto) s = s.replace(/\./g, "").replace(",", ".");
  else if (pto > virg && virg >= 0) s = s.replace(/,/g, "");
  else if (virg < 0 && (s.match(/\./g)?.length ?? 0) > 1) s = s.replace(/\./g, "");
  else if (virg < 0 && /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(".", "");
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** Lê CSV com separador ";" ou "," e aspas. Devolve linhas como objetos pelo cabeçalho normalizado. */
export function lerCsv(texto: string): Record<string, string>[] {
  const t = texto.replace(/^﻿/, "");
  const primeira = t.split(/\r?\n/, 1)[0] ?? "";
  const conta = (c: string) => primeira.split(c).length - 1;
  const sep = ["\t", ";", ","].reduce((a, b) => (conta(b) > conta(a) ? b : a));
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo);
      campo = "";
      if (linha.some((x) => x.trim())) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.some((x) => x.trim())) linhas.push(linha);
  if (linhas.length < 2) return [];
  const cab = linhas[0].map(normalizar);
  return linhas.slice(1).map((l) => Object.fromEntries(cab.map((h, i) => [h, (l[i] ?? "").trim()])));
}

export const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** Sinônimos de colunas aceitos (cabeçalho normalizado). */
const COLUNAS: Record<string, string[]> = {
  sku: ["sku", "codigo", "cod", "codigo_produto", "referencia", "ref", "part_number"],
  marca: ["marca", "fabricante", "brand"],
  modelo: ["modelo", "model"],
  descricao: ["descricao", "produto", "nome", "item", "description", "titulo"],
  categoria: ["categoria", "tipo", "grupo", "familia", "category"],
  preco: ["preco", "preco_unitario", "valor", "valor_unitario", "preco_r", "preco_un", "price", "preco_avista", "preco_a_vista"],
  disponibilidade: ["disponibilidade", "status", "situacao"],
  estoque: ["estoque", "qtd_estoque", "quantidade_estoque", "saldo", "stock"],
  condicoes: ["condicoes", "condicao", "condicoes_comerciais", "pagamento", "prazo"],
  url: ["url", "link", "link_produto", "pagina"],
  potenciaWp: ["potencia_wp", "potencia_w", "wp", "potencia_modulo", "potencia_pico", "potencia_kwp"],
  potenciaKw: ["potencia_kw", "kw", "potencia_nominal", "potencia_ca", "potencia_inversor"],
  vocV: ["voc", "voc_v", "tensao_circuito_aberto"],
  vmpV: ["vmp", "vmp_v", "vmpp"],
  iscA: ["isc", "isc_a", "corrente_curto"],
  impA: ["imp", "imp_a", "impp"],
  areaM2: ["area", "area_m2"],
  tensaoMaxCcV: ["tensao_max_cc", "vcc_max", "tensao_maxima_cc", "max_dc_voltage"],
  mpptMinV: ["mppt_min", "faixa_mppt_min"],
  mpptMaxV: ["mppt_max", "faixa_mppt_max"],
  nMppt: ["n_mppt", "mppts", "qtd_mppt", "numero_mppt"],
  correnteMaxMpptA: ["corrente_max_mppt", "corrente_entrada", "imax_mppt", "corrente_max_entrada"],
  fases: ["fases", "fase"],
  capacidadeKwh: ["capacidade_kwh", "kwh", "energia"],
  tensaoV: ["tensao", "tensao_v", "tensao_nominal"],
  secaoMm2: ["secao", "bitola", "secao_mm2", "mm2"],
  conector: ["conector", "tipo_conector"],
  tipoTelhado: ["telhado", "tipo_telhado", "cobertura", "tipo_estrutura"],
  modulosPorConjunto: ["modulos_por_conjunto", "qtd_modulos", "modulos"],
  unidade: ["unidade", "un", "und"],
  composicao: ["composicao", "conteudo", "conteudo_do_kit", "itens_do_kit", "componentes", "itens_kit", "composicao_do_kit"],
};

function pegar(l: Record<string, string>, chave: string): string | undefined {
  for (const k of COLUNAS[chave] ?? [chave]) if (l[k] !== undefined && l[k] !== "") return l[k];
  return undefined;
}

/** Classifica pela categoria informada ou, se ausente, pela primeira palavra-chave que aparece na descrição. */
const CHAVES: [RegExp, CategoriaCatalogo | "inv"][] = [
  [/\bkit\b|gerador/, "kit"],
  [/micro ?inversor/, "microinversor"],
  [/inversor/, "inv"],
  [/modulo|painel|placa/, "modulo"],
  [/bateria|lifepo|litio/, "bateria"],
  [/string ?box|disjuntor|\bdps\b|fusivel|quadro|protecao|seccionador|chave/, "protecao"],
  [/cabo|\bfio\b/, "cabo_ca"],
  [/conector|\bmc4\b|adaptador|derivacao/, "conector"],
  [/parafuso|porca|arruela|grampo|presilha|fixador|chumbador|rebite|\bclip\b|terminal de aterramento|emenda|tampa de perfil|ponteira|mao francesa|abracadeira/, "fixacao"],
  [/estrutura|perfil|trilho|suporte|gancho|fixacao|telhado|\bsolo\b|\blaje\b/, "estrutura"],
];
export function categorizar(texto: string): CategoriaCatalogo {
  const s = normalizar(texto).replace(/_/g, " ");
  let melhor: { pos: number; cat: CategoriaCatalogo | "inv" } | null = null;
  for (const [re, cat] of CHAVES) {
    const m = re.exec(s);
    if (m && (!melhor || m.index < melhor.pos)) melhor = { pos: m.index, cat };
  }
  if (!melhor) return "acessorio";
  if (melhor.cat === "inv") return /hibrid/.test(s) ? "inversor_hibrido" : /off ?grid|isolad/.test(s) ? "inversor_offgrid" : "inversor_ongrid";
  if (melhor.cat === "cabo_ca") return /solar|\bcc\b|\bdc\b|fotovolt/.test(s) ? "cabo_cc" : "cabo_ca";
  return melhor.cat;
}

export interface ResultadoImportacao {
  itens: ItemCatalogo[];
  ignoradas: { linha: number; motivo: string }[];
}

/**
 * Converte linhas (CSV ou JSON da IA) em itens. `confirmado` diz se os preços vieram direto da fonte
 * (planilha exportada) ou se ainda precisam de conferência (leitura por IA).
 */
export function converterLinhas(
  linhas: Record<string, unknown>[],
  opcoes: { fornecedor: string; origem: string; consultadoEm: string; confirmado: boolean; novoId: () => string },
): ResultadoImportacao {
  const itens: ItemCatalogo[] = [];
  const ignoradas: ResultadoImportacao["ignoradas"] = [];
  linhas.forEach((bruta, i) => {
    const l: Record<string, string> = {};
    for (const [k, v] of Object.entries(bruta)) if (v !== null && v !== undefined) l[normalizar(k)] = String(v).trim();
    const descricao = pegar(l, "descricao") ?? [pegar(l, "marca"), pegar(l, "modelo")].filter(Boolean).join(" ");
    if (!descricao) return ignoradas.push({ linha: i + 2, motivo: "sem descrição" });
    const catTxt = pegar(l, "categoria");
    const categoria = categorizar(`${catTxt ?? ""} ${descricao}`);
    const esp: Especificacoes = {};
    for (const k of ["vocV", "vmpV", "iscA", "impA", "areaM2", "tensaoMaxCcV", "mpptMinV", "mpptMaxV", "nMppt", "correnteMaxMpptA", "capacidadeKwh", "tensaoV", "secaoMm2", "modulosPorConjunto"] as const) {
      const n = numeroBR(pegar(l, k));
      if (n !== undefined && n > 0) esp[k] = n;
    }
    let wp = numeroBR(pegar(l, "potenciaWp"));
    if (wp !== undefined && /kwp/.test(Object.keys(l).find((k) => COLUNAS.potenciaWp.includes(k) && l[k]) ?? "")) wp *= 1000;
    if (wp && wp > 0) esp.potenciaWp = wp;
    const kw = numeroBR(pegar(l, "potenciaKw"));
    if (kw && kw > 0) esp.potenciaKw = kw > 1000 ? kw / 1000 : kw;
    // Potência escrita na descrição, quando não há coluna própria.
    if (!esp.potenciaWp && (categoria === "modulo" || categoria === "kit")) {
      const m = descricao.match(/(\d+(?:[.,]\d+)?)\s*(k?wp)\b/i) ?? descricao.match(/(\d{3})\s*w\b/i);
      if (m) esp.potenciaWp = (numeroBR(m[1]) ?? 0) * (/k/i.test(m[2] ?? "") ? 1000 : 1);
    }
    if (!esp.potenciaKw && (/inversor/.test(categoria) || categoria === "microinversor")) {
      const m = descricao.match(/(\d+(?:[.,]\d+)?)\s*kw\b/i);
      if (m) esp.potenciaKw = numeroBR(m[1]);
    }
    if (!esp.capacidadeKwh && categoria === "bateria") {
      const m = descricao.match(/(\d+(?:[.,]\d+)?)\s*kwh\b/i);
      if (m) esp.capacidadeKwh = numeroBR(m[1]);
    }
    const f = numeroBR(pegar(l, "fases"));
    if (f === 1 || f === 3) esp.fases = f;
    else if (/trif/i.test(descricao)) esp.fases = 3;
    else if (/monof/i.test(descricao)) esp.fases = 1;
    const con = pegar(l, "conector") ?? (/\bmc4\b/i.test(descricao) ? "MC4" : undefined);
    if (con) esp.conector = con;
    const tel = pegar(l, "tipoTelhado");
    if (tel) esp.tipoTelhado = tel;
    const comp = pegar(l, "composicao");
    if (comp) esp.composicao = comp.trim();
    const un = pegar(l, "unidade");
    if (un) esp.unidade = un;
    const preco = numeroBR(pegar(l, "preco"));
    const est = numeroBR(pegar(l, "estoque"));
    const url = pegar(l, "url");
    itens.push({
      id: opcoes.novoId(),
      fornecedor: opcoes.fornecedor,
      sku: pegar(l, "sku"),
      marca: pegar(l, "marca"),
      modelo: pegar(l, "modelo"),
      descricao,
      categoria,
      esp,
      preco: preco !== undefined && preco >= 0 ? preco : null,
      precoStatus: opcoes.confirmado && preco !== undefined ? "confirmado" : "nao_confirmado",
      disponibilidade: pegar(l, "disponibilidade"),
      estoque: est !== undefined && est >= 0 ? est : undefined,
      condicoes: pegar(l, "condicoes"),
      url: url && /^https:\/\//i.test(url) ? url : undefined,
      consultadoEm: opcoes.consultadoEm,
      origem: opcoes.origem,
    });
  });
  return { itens, ignoradas };
}
