import { describe, it, expect } from "vitest";
import ref from "./reference/referencias.json";
import { npv, irr, mirr, payback, pmt } from "@/lib/engine/finance";
import { dimensionarOnGrid, PERDAS_PADRAO, percentualFioB, type OnGridInput } from "@/lib/engine/ongrid";
import { analisarViabilidade } from "@/lib/engine/viability";
import { precificar, precoParaMargem, type PrecificacaoInput } from "@/lib/engine/pricing";
import { dimensionarOffGrid } from "@/lib/engine/offgrid";
import { calcularComissao, dividirComissao, comissaoLiberada, estorno } from "@/lib/engine/commissions";

const rel = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b) / Math.max(Math.abs(b), 1e-9)).toBeLessThan(tol);

describe("finanças básicas (referência numpy-financial)", () => {
  const f = ref.financas.fluxos;
  it("VPL", () => rel(npv(0.1, f), ref.financas.npv10));
  it("TIR", () => rel(irr(f)!, ref.financas.irr));
  it("TIRM", () => rel(mirr(f, 0.1, 0.12)!, ref.financas.mirr));
  it("PMT (PRICE)", () => rel(pmt(0.015, 24, 10000), ref.financas.pmt));
  it("TIR inexistente quando não há troca de sinal", () => expect(irr([100, 10, 10])).toBeNull());
  it("payback não atingido retorna null", () => expect(payback([-100, 10, 10, 10])).toBeNull());
  it("payback interpolado", () => expect(payback([-100, 50, 50, 50])).toBe(2));
});

const e = ref.ongrid.entrada;
const ongrid: OnGridInput = {
  consumoMensal: e.consumo,
  hsp: e.hsp,
  perdas: PERDAS_PADRAO,
  percentualCompensacao: 1,
  tipoLigacao: "bifasico",
  descontarDisponibilidade: true,
  modulo: { potenciaWp: e.moduloWp, areaM2: 2.58 },
  inversor: { potenciaKw: e.inversorKw },
  relacaoDcAcAlvo: e.dcac,
  fatorOcupacaoArea: 1.15,
  simultaneidade: e.simultaneidade,
  tarifa: { tarifaKwh: e.tarifa, fioBKwh: e.fioB, cip: e.cip },
  enquadramento: "GD2",
  anoInicio: e.ano,
};

describe("On Grid (referência independente em Python)", () => {
  const r = dimensionarOnGrid(ongrid);
  it("PR", () => rel(r.pr, ref.ongrid.pr));
  it("kWp necessário", () => rel(r.kwpNecessario, ref.ongrid.kwpNecessario));
  it("módulos e inversores", () => {
    expect(r.numeroModulos).toBe(ref.ongrid.modulos);
    expect(r.numeroInversores).toBe(ref.ongrid.inversores);
    rel(r.kwpInstalado, ref.ongrid.kwp);
  });
  it("geração anual", () => rel(r.geracaoAnual, ref.ongrid.geracaoAnual));
  it("economia ano 1 com Fio B 60 %", () => rel(r.balanco.totais.economia, ref.ongrid.economiaAno1));
  it("conservação de energia no balanço", () => {
    for (const m of r.balanco.meses) {
      expect(m.autoconsumo + m.injetada).toBeCloseTo(m.geracao, 6);
      expect(m.faturavel).toBeGreaterThanOrEqual(r.disponibilidadeKwh);
    }
  });
  it("rejeita entrada inválida", () => expect(() => dimensionarOnGrid({ ...ongrid, hsp: [1, 2] })).toThrow());
  it("tabela Fio B (Lei 14.300)", () => {
    expect(percentualFioB(2023, "GD2")).toBe(0.15);
    expect(percentualFioB(2028, "GD2")).toBe(0.9);
    expect(percentualFioB(2030, "GD2", 1)).toBe(1);
    expect(percentualFioB(2030, "GD1")).toBe(0);
  });
});

describe("viabilidade 25 anos (referência independente)", () => {
  const og = dimensionarOnGrid(ongrid);
  const v = analisarViabilidade({
    capex: ref.viabilidade.capex,
    horizonteAnos: 25,
    geracaoMensalAno1: og.geracaoMensal,
    consumoMensal: ongrid.consumoMensal,
    tarifa: ongrid.tarifa,
    disponibilidadeKwh: og.disponibilidadeKwh,
    simultaneidade: ongrid.simultaneidade,
    enquadramento: "GD2",
    anoInicio: 2026,
    fioBPos2028: 1,
    reajusteTarifario: 0.06,
    inflacao: 0.04,
    tma: 0.1,
    degradacaoAnual: 0.005,
    opexAnualPct: 0.01,
    substituicaoInversor: { ano: 12, custo: 6000 },
    valorResidualPct: 0.05,
    fatorEmissaoTco2Mwh: 0.025,
  });
  it("VPL", () => rel(v.vpl, ref.viabilidade.vpl));
  it("TIR", () => rel(v.tir!, ref.viabilidade.tir, 1e-5));
  it("TIRM", () => rel(v.tirm!, ref.viabilidade.tirm));
  it("payback simples", () => rel(v.paybackSimples!, ref.viabilidade.paybackSimples));
  it("payback descontado", () => rel(v.paybackDescontado!, ref.viabilidade.paybackDescontado));
  it("LCOE", () => rel(v.lcoe, ref.viabilidade.lcoe));
  it("ROI", () => rel(v.roi, ref.viabilidade.roi));
  it("informa payback não atingido", () => {
    const ruim = analisarViabilidade({ ...v && {
      capex: 10_000_000, horizonteAnos: 10, geracaoMensalAno1: og.geracaoMensal, consumoMensal: ongrid.consumoMensal,
      tarifa: ongrid.tarifa, disponibilidadeKwh: 50, simultaneidade: 0.3, enquadramento: "GD2", anoInicio: 2026,
      reajusteTarifario: 0, inflacao: 0, tma: 0.1, degradacaoAnual: 0, opexAnualPct: 0, valorResidualPct: 0, fatorEmissaoTco2Mwh: 0.025 } });
    expect(ruim.paybackSimples).toBeNull();
    expect(ruim.mensagens.join(" ")).toMatch(/não atingido/);
  });
});

describe("precificação", () => {
  const input: PrecificacaoInput = {
    itens: [
      { categoria: "kit", descricao: "Kit", quantidade: 1, unidade: "vb", custoUnitario: 30000 },
      { categoria: "execucao", descricao: "Instalação", quantidade: 1, unidade: "vb", custoUnitario: 12000 },
      { categoria: "engenharia", descricao: "Projeto", quantidade: 1, unidade: "vb", custoUnitario: 3000 },
      { categoria: "frete", descricao: "Frete", quantidade: 1, unidade: "vb", custoUnitario: 2500 },
      { categoria: "materiais_ac", descricao: "AC", quantidade: 1, unidade: "vb", custoUnitario: 1500 },
      { categoria: "administrativo", descricao: "Adm", quantidade: 1, unidade: "vb", custoUnitario: 1200 },
      { categoria: "seguros", descricao: "Seguro", quantidade: 1, unidade: "vb", custoUnitario: 800 },
    ],
    contingencia: 0.05,
    parcelaServicos: 0.3,
    percentuais: [
      { nome: "PIS/COFINS", tipo: "tributo", aliquota: 0.0365, base: "receita" },
      { nome: "ISS", tipo: "tributo", aliquota: 0.05, base: "servicos" },
      { nome: "ICMS", tipo: "tributo", aliquota: 0.12, base: "materiais" },
      { nome: "Comissão", tipo: "comissao", aliquota: 0.05, base: "receita" },
      { nome: "IRPJ/CSLL", tipo: "tributo", aliquota: 0.24, base: "lucro" },
    ],
    margemDesejada: 0.12,
    margemMinima: 0.08,
    comissoesFixas: 0,
    kwp: 10,
  };
  const r = precificar(input);
  it("custo total", () => rel(r.custoTotal, ref.precificacao.custoTotal));
  it("alíquota efetiva por base", () => rel(r.aliquotaEfetivaReceita, ref.precificacao.R));
  it("preço recomendado", () => rel(r.precoRecomendado, ref.precificacao.preco));
  it("preço mínimo", () => rel(r.precoMinimo, ref.precificacao.precoMinimo08));
  it("DRE fecha na margem desejada", () => rel(r.dreRecomendado.margemLiquida, 0.12));
  it("fórmula clássica sem tributo sobre lucro", () => rel(precoParaMargem(1000, 0.2, 0, 0.1), 1000 / 0.7));
  it("alerta de margem abaixo do mínimo", () => {
    const n = precificar({ ...input, precoNegociado: r.precoMinimo * 0.95 });
    expect(n.alertas.some((a) => a.includes("abaixo do mínimo"))).toBe(true);
  });
  it("rejeita soma ≥ 100 %", () => expect(() => precoParaMargem(1000, 0.8, 0, 0.3)).toThrow());
});

describe("Off Grid", () => {
  const r = dimensionarOffGrid({
    cargas: [
      { nome: "Geladeira", quantidade: 1, potenciaW: 150, horasDia: 10, simultaneidade: 1, fatorPartida: 5, essencial: true, fracaoNoturna: 0.5 },
      { nome: "Lâmpadas LED", quantidade: 10, potenciaW: 10, horasDia: 6, simultaneidade: 1, fatorPartida: 1, essencial: true, fracaoNoturna: 1 },
      { nome: "TV", quantidade: 1, potenciaW: 100, horasDia: 5, simultaneidade: 1, fatorPartida: 1, essencial: false, fracaoNoturna: 1 },
    ],
    hspPiorMes: 4,
    pr: 0.75,
    diasAutonomia: 2,
    tecnologia: "lifepo4",
    tensaoBancoV: 48,
    bateria: { capacidadeKwh: 2.4, tensaoV: 48 },
    modulo: { potenciaWp: 550 },
    inversorKw: 3,
    inversorSurto: 2,
    margemInversor: 1.25,
  });
  it("consumo diário = 1,5 + 0,6 + 0,5 kWh", () => expect(r.consumoDiarioKwh).toBeCloseTo(2.6, 10));
  it("capacidade nominal = E × autonomia ÷ (DoD × η)", () => expect(r.capacidadeNominalKwh).toBeCloseTo((2.6 * 2) / (0.9 * 0.95), 10));
  it("baterias suficientes", () => expect(r.baterias.capacidadeTotalKwh).toBeGreaterThanOrEqual(r.capacidadeNominalKwh));
  it("pico inclui partida do maior motor", () => expect(r.potenciaPicoW).toBe(350 + 150 * 4));
  it("exige perfil de cargas", () => expect(() => dimensionarOffGrid({ cargas: [] } as never)).toThrow(/perfil de cargas/));
});

describe("comissões", () => {
  const d = { receitaBruta: 100000, receitaLiquida: 80000, margemContribuicao: 30000, lucroLiquido: 12000, margemLiquida: 0.12 } as never;
  it("percentual sobre bruto", () => expect(calcularComissao({ nome: "", tipo: "percentual", base: "bruto", percentual: 0.03, valorFixo: 0 }, d, 0.3).valor).toBe(3000));
  it("faixas por valor", () =>
    expect(calcularComissao({ nome: "", tipo: "percentual", base: "bruto", percentual: 0, valorFixo: 0, faixas: [{ aPartirDe: 0, percentual: 0.02 }, { aPartirDe: 80000, percentual: 0.04 }] }, d, 0.3).valor).toBe(4000));
  it("bônus por margem", () =>
    expect(calcularComissao({ nome: "", tipo: "percentual", base: "lucro", percentual: 0.1, valorFixo: 0, bonusMargem: { margemMinima: 0.1, percentualAdicional: 0.05 } }, d, 0.3).valor).toBeCloseTo(1800, 8));
  it("compartilhada soma 100 %", () => {
    expect(dividirComissao(1000, [{ nome: "A", participacao: 0.6 }, { nome: "B", participacao: 0.4 }]).map((x) => x.valor)).toEqual([600, 400]);
    expect(() => dividirComissao(1000, [{ nome: "A", participacao: 0.6 }])).toThrow();
  });
  it("liberação proporcional ao recebimento", () => expect(comissaoLiberada({ comissao: 3000, preco: 100000, recebido: 50000, pago: 1000 }).aPagar).toBe(500));
  it("estorno", () => expect(estorno({ pago: 2000, percentualRetido: 0.25 })).toBe(1500));
});

describe("validação de entradas da proposta", async () => {
  const { estadoInicial, calcularProposta } = await import("../src/lib/proposta");
  const base = () => {
    const e = estadoInicial("on_grid", 2026);
    e.irradiacao.hsp = Array(12).fill(4.5);
    e.consumoMensal = Array(12).fill(500);
    e.equipamentos.modulo = { descricao: "Módulo teste", custo: 700, potenciaWp: 585, areaM2: 2.6 };
    e.equipamentos.inversor = { descricao: "Inversor teste", custo: 5000, potenciaKw: 5 };
    e.onGrid.tarifaKwh = 1.1;
    e.onGrid.fioBKwh = 0.25;
    e.parametrosCustos = { ...e.parametrosCustos, estruturaPorModulo: 120, maoDeObraPorKwp: 450, engenhariaFixa: 900 };
    return e;
  };
  it("equipamentos digitados manualmente calculam como os do catálogo", () => {
    const e = base();
    e.equipamentos.modulo = { ...e.equipamentos.modulo, manual: true };
    e.equipamentos.inversor = { ...e.equipamentos.inversor, manual: true };
    const r = calcularProposta(e);
    expect(r.erros).toEqual([]);
    expect(r.precificacao!.precoFinal).toBeCloseTo(calcularProposta(base()).precificacao!.precoFinal, 6);
  });
  it("estado válido calcula sem pendências", () => {
    const r = calcularProposta(base());
    expect(r.erros).toEqual([]);
    expect(r.precificacao!.precoFinal).toBeGreaterThan(0);
  });
  it.each([
    ["consumo negativo", (e: ReturnType<typeof base>) => { e.consumoMensal[3] = -10; }],
    ["perda vazia", (e: ReturnType<typeof base>) => { e.onGrid.perdas.sujeira = NaN; }],
    ["margem ≥ 100 %", (e: ReturnType<typeof base>) => { e.comercial.margemDesejada = 1; }],
    ["TMA negativa", (e: ReturnType<typeof base>) => { e.premissas.tma = -1; }],
    ["relação DC/AC zero", (e: ReturnType<typeof base>) => { e.onGrid.relacaoDcAcAlvo = 0; }],
    ["custo de módulo negativo", (e: ReturnType<typeof base>) => { e.equipamentos.modulo.custo = -1; }],
    ["custos de instalação não definidos", (e: ReturnType<typeof base>) => { e.parametrosCustos = Object.fromEntries(Object.keys(e.parametrosCustos).map((k) => [k, 0])) as unknown as typeof e.parametrosCustos; }],
    ["módulo digitado sem descrição", (e: ReturnType<typeof base>) => { e.equipamentos.modulo = { ...e.equipamentos.modulo, manual: true, descricao: " " }; }],
    ["inversor digitado sem custo", (e: ReturnType<typeof base>) => { e.equipamentos.inversor = { ...e.equipamentos.inversor, manual: true, custo: 0 }; }],
    ["valor nulo vindo do JSON", (e: ReturnType<typeof base>) => { (e.premissas as unknown as Record<string, unknown>).inflacao = null; }],
  ])("recusa %s com mensagem e sem calcular preço", (_n, mut) => {
    const e = base();
    mut(e);
    const r = calcularProposta(e);
    expect(r.erros.length).toBeGreaterThan(0);
    expect(r.precificacao).toBeUndefined();
  });
});

describe("modelo de custos por kit", async () => {
  const { gerarItensKit, custosKitVazios } = await import("@/lib/engine/bom");
  const { calcularProposta, estadoInicial } = await import("@/lib/proposta");
  const p = { ...(await import("@/lib/engine/bom")).parametrosCustosVazios(), fretePctKit: 0.03, administrativoPctDireto: 0.02 };
  const base = { kwp: 5, modulos: { descricao: "M", quantidade: 10, custoUnitario: 500 }, inversores: { descricao: "I", quantidade: 1, custoUnitario: 4000 } };
  it("valor do kit substitui o custo dos equipamentos e serviços aceitam total ou por kWp", () => {
    const kit = custosKitVazios();
    kit.valorKit = { valor: 12000, base: "total" };
    kit.instalacao = { valor: 400, base: "kwp" };
    kit.desenvolvimentoProjeto = { valor: 1000, base: "total" };
    const itens = gerarItensKit({ ...base, kit, p });
    const total = (c: string) => itens.filter((i) => i.categoria === c).reduce((a, i) => a + i.quantidade * i.custoUnitario, 0);
    expect(total("kit")).toBe(12000);
    expect(total("execucao")).toBe(2000);
    expect(total("engenharia")).toBe(1000);
    expect(total("frete")).toBeCloseTo(360, 2);
    expect(total("administrativo")).toBeCloseTo((12000 + 2000 + 1000 + 360) * 0.02, 2);
    expect(itens.some((i) => i.descricao === "M (incluso no kit)" && i.quantidade === 10)).toBe(true);
  });
  it("sem valor do kit usa o custo unitário dos equipamentos", () => {
    const kit = custosKitVazios();
    kit.materialCa = { valor: 100, base: "kwp" };
    const itens = gerarItensKit({ ...base, kit, p });
    expect(itens.filter((i) => i.categoria === "kit").reduce((a, i) => a + i.quantidade * i.custoUnitario, 0)).toBe(9000);
  });
  it("proposta com kit informado não exige custo unitário dos equipamentos", () => {
    const e = estadoInicial("on_grid", 2027);
    e.consumoMensal = Array(12).fill(500);
    e.irradiacao.hsp = Array(12).fill(4.5);
    e.onGrid.tarifaKwh = 1;
    e.onGrid.fioBKwh = 0.25;
    e.equipamentos = { modulo: { descricao: "M", custo: 0, potenciaWp: 600, areaM2: 2.7 }, inversor: { descricao: "I", custo: 0, potenciaKw: 5 } };
    e.custosKit = custosKitVazios();
    expect(calcularProposta(e).erros.join(" ")).toMatch(/selecione o kit/);
    e.custosKit.valorKit = { valor: 2500, base: "kwp" };
    const r = calcularProposta(e);
    expect(r.erros).toEqual([]);
    expect(r.precificacao!.custoDireto).toBeGreaterThan(2500 * r.kwp - 0.01);
  });

  it("sem kit selecionado não usa o custo unitário de módulos e inversores", () => {
    const e = estadoInicial("on_grid", 2027);
    e.consumoMensal = Array(12).fill(500);
    e.irradiacao.hsp = Array(12).fill(4.5);
    e.onGrid.tarifaKwh = 1;
    e.onGrid.fioBKwh = 0.25;
    e.equipamentos = { modulo: { descricao: "M", custo: 700, potenciaWp: 600, areaM2: 2.7 }, inversor: { descricao: "I", custo: 4000, potenciaKw: 5 } };
    e.custosKit = { ...custosKitVazios(), desenvolvimentoProjeto: { valor: 1000, base: "total" }, instalacao: { valor: 300, base: "kwp" } };
    const r = calcularProposta(e);
    expect(r.precificacao).toBeUndefined();
    expect(r.erros.join(" ")).toMatch(/selecione o kit sugerido de menor preço/);
  });
});

describe("custo e preço: TIR, payback e valor por kWp com kit", async () => {
  const { estadoInicial, calcularProposta } = await import("../src/lib/proposta");
  const { custosKitVazios } = await import("../src/lib/engine/bom");
  const comKit = () => {
    const e = estadoInicial("on_grid", 2027);
    e.consumoMensal = Array(12).fill(700);
    e.irradiacao.hsp = [4.2, 4.3, 4.4, 4.3, 4.5, 4.7, 4.9, 5.3, 5.4, 5.2, 4.9, 4.5];
    e.onGrid.tarifaKwh = 1.05;
    e.onGrid.fioBKwh = 0.3;
    e.equipamentos = { modulo: { descricao: "Módulo 650 W", custo: 0, potenciaWp: 650 }, inversor: { descricao: "Inversor 6 kW", custo: 0, potenciaKw: 6 } };
    e.kitSistema = { chave: "k", fornecedor: "Teste", nome: "Kit 6,5 kWp", modulos: 10, inversores: 1 };
    e.custosKit = { ...custosKitVazios(), valorKit: { valor: 19800, base: "total" }, desenvolvimentoProjeto: { valor: 300, base: "kwp" }, instalacao: { valor: 300, base: "kwp" }, mobilizacao: { valor: 1250, base: "total" } };
    e.parametrosCustos = { ...e.parametrosCustos, fretePctKit: 0.03, seguroPctKit: 0, garantiaPctKit: 0, administrativoPctDireto: 0 };
    e.comercial = { ...e.comercial, contingencia: 0, parcelaServicos: 0.2, margemDesejada: 0.25, margemMinima: 0.2, comissoesFixas: 0, percentuais: [{ nome: "PIS/COFINS", tipo: "tributo", aliquota: 0.0365, base: "receita" }, { nome: "ISS", tipo: "tributo", aliquota: 0.05, base: "servicos" }, { nome: "Comissão", tipo: "comissao", aliquota: 0.05, base: "receita" }], precoNegociado: null };
    return e;
  };
  it("preço = custo ÷ (1 − R − m), valor por kWp = preço ÷ kWp", () => {
    const r = calcularProposta(comKit());
    expect(r.erros).toEqual([]);
    const p = r.precificacao!;
    const custo = 19800 + 300 * 6.5 + 300 * 6.5 + 1250 + 19800 * 0.03;
    expect(p.custoTotal).toBeCloseTo(custo, 2);
    const R = 0.0365 + 0.05 * 0.2 + 0.05;
    expect(p.precoFinal).toBeCloseTo(custo / (1 - R - 0.25), 2);
    expect(p.precoPorKwp).toBeCloseTo(p.precoFinal / 6.5, 2);
    expect(p.dre.margemLiquida).toBeCloseTo(0.25, 6);
  });
  it("TIR zera o VPL do fluxo, payback interpolado e troca do inversor pelo % do CAPEX quando o kit não dá o custo do inversor", () => {
    const e = comKit();
    const r = calcularProposta(e);
    const v = r.viabilidade!;
    const capex = r.precificacao!.precoFinal;
    const fluxos = [-capex, ...v.fluxos.map((l) => l.fluxo)];
    const vpl = (t: number) => fluxos.reduce((a, f, k) => a + f / (1 + t) ** k, 0);
    expect(Math.abs(vpl(v.tir!))).toBeLessThan(0.01);
    let acc = -capex;
    let pb = 0;
    for (let k = 1; k < fluxos.length; k++) {
      if (acc + fluxos[k] >= 0) {
        pb = k - 1 + -acc / fluxos[k];
        break;
      }
      acc += fluxos[k];
    }
    expect(v.paybackSimples).toBeCloseTo(pb, 6);
    const troca = v.fluxos.find((l) => l.ano === e.premissas.substituicaoInversorAno)!;
    expect(troca.substituicoes).toBeCloseTo(capex * e.premissas.substituicaoInversorPctCapex * (1 + e.premissas.inflacao) ** (e.premissas.substituicaoInversorAno - 1), 2);
  });
  it("sem Fio B (GD2) ou sem tarifa a proposta fica com pendência", () => {
    const e = comKit();
    e.onGrid.fioBKwh = 0;
    expect(calcularProposta(e).erros.join(" ")).toMatch(/Fio B/);
    e.onGrid.tarifaKwh = 0;
    expect(calcularProposta(e).erros.join(" ")).toMatch(/tarifa/);
  });
  it("Fio B reduz a economia e piora TIR e payback", () => {
    const com = calcularProposta(comKit()).viabilidade!;
    const e = comKit();
    e.onGrid.fioBKwh = 0.6;
    const mais = calcularProposta(e).viabilidade!;
    expect(mais.economiaAno1).toBeLessThan(com.economiaAno1);
    expect(mais.tir!).toBeLessThan(com.tir!);
    expect(mais.paybackSimples!).toBeGreaterThan(com.paybackSimples!);
  });
  it("ISS com parcela de serviços em 0 % gera alerta", () => {
    const e = comKit();
    e.comercial.parcelaServicos = 0;
    expect(calcularProposta(e).precificacao!.alertas.join(" ")).toMatch(/ISS/);
  });
});
