import { describe, it, expect } from "vitest";
import { numeroBR, lerCsv, converterLinhas, categorizar, resumirOrcamento, verificarCompatibilidade, sugerir, limitesString, type ItemCatalogo, type LinhaOrcamento } from "@/lib/catalogo";

let n = 0;
const op = { fornecedor: "Aldo Solar", origem: "teste", consultadoEm: "2026-12-11T10:00:00Z", confirmado: true, novoId: () => `i${++n}` };
const item = (p: Partial<ItemCatalogo>): ItemCatalogo => ({ id: `x${++n}`, fornecedor: "Aldo Solar", descricao: "item", categoria: "acessorio", esp: {}, preco: 10, precoStatus: "confirmado", consultadoEm: "2026-12-11T10:00:00Z", origem: "teste", ...p });
const linha = (i: ItemCatalogo, q: number): LinhaOrcamento => ({ itemId: i.id, quantidade: q, item: i });

describe("importação de catálogo", () => {
  it("lê números brasileiros", () => {
    expect(numeroBR("R$ 9.500,00")).toBe(9500);
    expect(numeroBR("1234.5")).toBe(1234.5);
    expect(numeroBR("1.234")).toBe(1234);
    expect(numeroBR("550 W")).toBe(550);
    expect(numeroBR("—")).toBeUndefined();
  });
  it("lê CSV com ponto e vírgula, aspas e sinônimos de colunas", () => {
    const csv = 'Código;Produto;Marca;Preço;Estoque;Link\nA1;"Módulo 550W MC4; bifacial";Marca X;"R$ 650,00";12;https://exemplo.com/a1\nA2;Inversor 5kW monofásico;Marca Y;;0;javascript:alert(1)\n;;;;;\n';
    const linhas = lerCsv(csv);
    expect(linhas).toHaveLength(2);
    const { itens } = converterLinhas(linhas, op);
    expect(itens[0]).toMatchObject({ sku: "A1", categoria: "modulo", preco: 650, precoStatus: "confirmado", estoque: 12, url: "https://exemplo.com/a1" });
    expect(itens[0].esp).toMatchObject({ potenciaWp: 550, conector: "MC4" });
    expect(itens[1]).toMatchObject({ categoria: "inversor_ongrid", preco: null, precoStatus: "nao_confirmado", url: undefined });
    expect(itens[1].esp).toMatchObject({ potenciaKw: 5, fases: 1 });
  });
  it("leitura por IA nunca vem como confirmada", () => {
    const { itens } = converterLinhas([{ descricao: "Cabo solar 6mm preto", preco: "8,90" }], { ...op, confirmado: false });
    expect(itens[0]).toMatchObject({ categoria: "cabo_cc", preco: 8.9, precoStatus: "nao_confirmado" });
  });
  it("categoriza por palavras", () => {
    expect(categorizar("Microinversor 2kW")).toBe("microinversor");
    expect(categorizar("Inversor híbrido 6kW")).toBe("inversor_hibrido");
    expect(categorizar("Estrutura telhado cerâmico 4 módulos")).toBe("estrutura");
    expect(categorizar("String box 2E/2S")).toBe("protecao");
    expect(categorizar("Kit gerador 5,5 kWp")).toBe("kit");
  });
});

const mod = item({ descricao: "Módulo 550", categoria: "modulo", preco: 600, esp: { potenciaWp: 550, vocV: 49.6, vmpV: 41.7, iscA: 14, conector: "MC4" } });
const inv = item({ descricao: "Inversor 5 kW", categoria: "inversor_ongrid", preco: 5000, esp: { potenciaKw: 5, tensaoMaxCcV: 600, mpptMinV: 90, mpptMaxV: 520, nMppt: 2, correnteMaxMpptA: 16 } });

describe("orçamento", () => {
  it("separa total confirmado, sem preço e encargos pendentes", () => {
    const semPreco = item({ categoria: "estrutura", preco: null, precoStatus: "nao_confirmado" });
    const r = resumirOrcamento([linha(mod, 10), linha(inv, 1), linha(semPreco, 3)], { frete: null, impostos: 300, outros: null, inclusoNoPreco: false });
    expect(r.totalEquipamentos).toBe(11000);
    expect(r.itensSemPreco).toHaveLength(1);
    expect(r.encargosPendentes).toEqual(["Frete"]);
    expect(r.totalGeral).toBe(11300);
    expect(r.potenciaModulosWp).toBe(5500);
  });
});

describe("compatibilidade", () => {
  it("limites de string com valor típico sinalizado", () => {
    const l = limitesString(mod, inv);
    expect(l.estimado).toBe(true);
    expect(l.maxSerie).toBe(11);
    expect(l.maxStringsPorMppt).toBe(1);
  });
  it("aprova arranjo viável e acusa falta de dados", () => {
    const r = verificarCompatibilidade([linha(mod, 10), linha(inv, 1)]);
    expect(r.find((v) => v.tema === "Strings")?.nivel).toBe("aviso");
    expect(r.find((v) => v.tema === "Dimensionamento")?.nivel).toBe("ok");
    const semDados = item({ categoria: "inversor_ongrid", esp: { potenciaKw: 5 } });
    expect(verificarCompatibilidade([linha(mod, 10), linha(semDados, 1)]).find((v) => v.tema === "Strings")?.nivel).toBe("insuficiente");
  });
  it("acusa razão CC/CA alta e conector diferente", () => {
    const con = item({ categoria: "conector", esp: { conector: "MC3" } });
    const r = verificarCompatibilidade([linha(mod, 20), linha(inv, 1), linha(con, 4)]);
    expect(r.find((v) => v.tema === "Dimensionamento")?.nivel).toBe("erro");
    expect(r.find((v) => v.tema === "Conectores")?.nivel).toBe("erro");
  });
  it("sugere combinações ordenadas por custo", () => {
    const inv6 = item({ categoria: "inversor_ongrid", preco: 5500, esp: { ...inv.esp, potenciaKw: 6 } });
    const s = sugerir([mod, inv, inv6], 5.5, "ongrid");
    expect(s.length).toBeGreaterThan(0);
    expect(s[0]).toMatchObject({ nModulos: 10, custo: 11000 });
  });
});

describe("colar tabela", () => {
  it("aceita texto separado por tabulação (copiado do navegador)", () => {
    const l = lerCsv("SKU\tDescrição\tPreço\nB7\tCabo solar 6mm vermelho\t1.234,50\n");
    expect(l[0]).toMatchObject({ sku: "B7", preco: "1.234,50" });
  });
});

import { indiceMenor, candidatosKit } from "@/lib/catalogo";
describe("cotação do kit por fornecedor", () => {
  it("aponta o menor valor informado e ignora vazio", () => {
    expect(indiceMenor([{ fornecedor: "Aldo Solar", valor: 15000 }, { fornecedor: "Belenus", valor: 14200 }])).toBe(1);
    expect(indiceMenor([{ fornecedor: "Aldo Solar", valor: 15000 }, { fornecedor: "Belenus", valor: null }])).toBe(0);
    expect(indiceMenor([{ fornecedor: "Aldo Solar", valor: null }])).toBeNull();
  });
  it("lista kits de potência próxima e opções com itens do fornecedor", () => {
    const k1 = item({ fornecedor: "Belenus", categoria: "kit", descricao: "Kit 5,5 kWp", preco: 14000, esp: { potenciaWp: 5500 } });
    const k2 = item({ fornecedor: "Belenus", categoria: "kit", descricao: "Kit 10 kWp", preco: 24000, esp: { potenciaWp: 10000 } });
    const op = { id: "o1", nome: "A", linhas: [linha(mod, 10), linha(inv, 1)], encargos: { frete: null, impostos: null, outros: null, inclusoNoPreco: false }, historico: [], criadoEm: "", atualizadoEm: "" };
    const c = candidatosKit("Belenus", [k1, k2, mod], [op], 5.5);
    expect(c.map((x) => x.valor)).toEqual([14000, 24000]);
    expect(c[1].rotulo).toContain("acima do dimensionado");
    const a = candidatosKit("Aldo Solar", [k1], [op], 5.5)[0];
    expect(a).toMatchObject({ chave: "opcao:o1", valor: 11000 });
    expect(a.itens.map((x) => x.quantidade)).toEqual([10, 1]);
  });
});

describe("opções de kit com conteúdo", async () => {
  const { lerComposicao, opcoesDeKit, converterLinhas, lerCsv } = await import("@/lib/catalogo");
  it("lê a composição escrita em texto", () => {
    expect(lerComposicao("8x Módulo 585 W; 1 x Inversor 5 kW | (2) String box + 1 un Estrutura cerâmica")).toEqual([
      { descricao: "Módulo 585 W", quantidade: 8, unidade: "un" },
      { descricao: "Inversor 5 kW", quantidade: 1, unidade: "un" },
      { descricao: "String box", quantidade: 2, unidade: "un" },
      { descricao: "Estrutura cerâmica", quantidade: 1, unidade: "un" },
    ]);
    expect(lerComposicao("30 m Cabo solar 6 mm² | 4 pares Conector MC4")).toEqual([
      { descricao: "Cabo solar 6 mm²", quantidade: 30, unidade: "m" },
      { descricao: "Conector MC4", quantidade: 4, unidade: "par" },
    ]);
    expect(lerComposicao("Cabo solar 4 mm²")).toEqual([{ descricao: "Cabo solar 4 mm²", quantidade: 1, unidade: "un" }]);
  });
  it("lista kits dos dois fornecedores com conteúdo, do menor preço, fora da faixa no fim", () => {
    let n = 0;
    const conv = (f: string, csv: string) => converterLinhas(lerCsv(csv), { fornecedor: f, origem: "teste", consultadoEm: "2026-12-12T10:00:00Z", confirmado: true, novoId: () => `id${n++}` }).itens;
    const cat = [
      ...conv("Aldo Solar", "descricao;preco;potencia_wp;composicao\nKit 4,68 kWp;15000;4680;8x Módulo 585 W; 1x Inversor 5 kW\nKit 10 kWp;24000;10000;"),
      ...conv("Belenus", "descricao;preco;potencia_wp;composicao\nKit 4,8 kWp;14200;4800;8x Módulo 600 W | 1x Inversor 5 kW | 1x Estrutura"),
    ];
    const l = opcoesDeKit(["Aldo Solar", "Belenus"], cat, [], 4.68);
    expect(l.map((k) => [k.fornecedor, k.valor])).toEqual([["Belenus", 14200], ["Aldo Solar", 15000], ["Aldo Solar", 24000]]);
    expect(l[0].itens).toHaveLength(3);
    expect(l[0].conteudoDetalhado).toBe(true);
    expect(l[2].foraDaFaixa).toBe("acima");
    expect(l[2].conteudoDetalhado).toBe(false);
  });
});

describe("kit como base do sistema", async () => {
  const { lerKitTecnico, kitRecomendado, lerComposicao } = await import("@/lib/catalogo");
  const { estadoInicial, calcularProposta } = await import("@/lib/proposta");
  it("identifica módulo, inversor e bateria pelo que está escrito", () => {
    const t = lerKitTecnico(lerComposicao("8x Módulo BelDemo 600 W | 1x Inversor BelDemo 5 kW | 2x Bateria LiFePO4 5,12 kWh 51,2 V | 1x Estrutura"));
    expect(t.modulo).toMatchObject({ quantidade: 8, potenciaWp: 600 });
    expect(t.inversor).toMatchObject({ quantidade: 1, potenciaKw: 5, tipo: "inversor" });
    expect(t.bateria).toMatchObject({ quantidade: 2, capacidadeKwh: 5.12, tensaoV: 51.2 });
    expect(lerKitTecnico(lerComposicao("4x Microinversor 2000W | 16x Painel 550Wp")).inversor).toMatchObject({ potenciaKw: 2, tipo: "microinversor" });
    expect(lerKitTecnico(lerComposicao("Kit fotovoltaico 5 kWp")).modulo).toBeUndefined();
  });
  it("recomenda o menor preço na faixa de potência", () => {
    const k = (chave: string, kwp: number, valor: number) => ({ chave, rotulo: chave, fornecedor: "x", nome: chave, kwp, valor, origem: "", precoConfirmado: true, conteudoDetalhado: true, itens: [] });
    const l = [k("a", 4.68, 15300), k("b", 4.8, 14900), k("c", 4.2, 12000), k("d", 10, 24000)];
    expect(kitRecomendado(l, 4.6)?.chave).toBe("b");
    expect(kitRecomendado(l, 8)?.chave).toBe("d");
    expect(kitRecomendado(l, 0)).toBeUndefined();
  });
  it("com kit, as quantidades são as do kit e o custo vem do Valor do Kit", () => {
    const e = estadoInicial("on_grid", 2027);
    e.irradiacao.hsp = Array(12).fill(4.5);
    e.consumoMensal = Array(12).fill(600);
    e.onGrid.tarifaKwh = 1;
    e.onGrid.fioBKwh = 0.25;
    e.equipamentos.modulo = { descricao: "Módulo 600 W", custo: 0, potenciaWp: 600 };
    e.equipamentos.inversor = { descricao: "Inversor 5 kW", custo: 0, potenciaKw: 5 };
    e.kitSistema = { chave: "item:1", fornecedor: "Belenus", nome: "Kit 4,8", modulos: 8, inversores: 1 };
    e.custosKit = { valorKit: { valor: 14900, base: "total" }, desenvolvimentoProjeto: { valor: 1000, base: "total" }, mobilizacao: { valor: 0, base: "total" }, instalacao: { valor: 400, base: "kwp" }, materialCa: { valor: 0, base: "kwp" } };
    const r = calcularProposta(e);
    expect(r.erros).toEqual([]);
    expect(r.onGrid!.numeroModulos).toBe(8);
    expect(r.kwp).toBeCloseTo(4.8, 6);
    expect(r.onGrid!.areaNecessaria).toBe(0);
    expect(r.precificacao!.precoFinal).toBeGreaterThan(14900);
  });
});
