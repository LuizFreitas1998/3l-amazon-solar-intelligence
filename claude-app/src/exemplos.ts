/** Dados de exemplo — TODOS FICTÍCIOS. Só são gravados quando a pessoa pede (Configurações). */
import { calcularProposta, estadoInicial, type EstadoProposta } from "@/lib/proposta";
import { CONFIG_COMERCIAL_PADRAO, PREMISSAS_PADRAO } from "@/lib/domain";
import type { ParametrosCustos, CustosKit } from "@/lib/engine/bom";
import type { Cliente, Equipamento, Proposta } from "./store";
import { resumir } from "./negocio";

export const CUSTOS_DEMO: ParametrosCustos = {
  estruturaPorModulo: 120,
  caboSolarPorModulo: 4,
  precoCaboSolarM: 6.5,
  conectoresPorModulo: 0.5,
  precoConectorPar: 18,
  protecaoDcPorInversor: 650,
  materiaisAcPorKwp: 180,
  monitoramento: 0,
  engenhariaFixa: 900,
  engenhariaPorKwp: 60,
  maoDeObraPorKwp: 450,
  mobilizacao: 400,
  fretePctKit: 0.03,
  seguroPctKit: 0.005,
  administrativoPctDireto: 0.03,
  garantiaPctKit: 0.01,
};

/** Padrão FICTÍCIO do modelo por kit. O valor do kit é obrigatório; cada exemplo define o seu abaixo. */
export const KIT_DEMO: CustosKit = {
  valorKit: { valor: 0, base: "total" },
  desenvolvimentoProjeto: { valor: 1200, base: "total" },
  mobilizacao: { valor: 400, base: "total" },
  instalacao: { valor: 450, base: "kwp" },
  materialCa: { valor: 180, base: "kwp" },
};

export function dadosExemplo(agora = new Date().toISOString()) {
  const eq = (id: string, x: Omit<Equipamento, "id" | "criadoEm" | "ficticio">): Equipamento => ({ id, ...x, ficticio: true, criadoEm: agora });
  const equipamentos: Equipamento[] = [
    eq("demo-mod-585", { tipo: "modulo", fabricante: "SolDemo", modelo: "SD-585M Bifacial", potenciaWp: 585, areaM2: 2.58, custo: 520, garantiaAnos: 12, fornecedor: "Distribuidora Fictícia" }),
    eq("demo-mod-610", { tipo: "modulo", fabricante: "SolDemo", modelo: "SD-610M", potenciaWp: 610, areaM2: 2.7, custo: 560, garantiaAnos: 12, fornecedor: "Distribuidora Fictícia" }),
    eq("demo-inv-5k", { tipo: "inversor", fabricante: "InverDemo", modelo: "ID-5K", potenciaKw: 5, custo: 4200, garantiaAnos: 10, fornecedor: "Distribuidora Fictícia" }),
    eq("demo-inv-10k", { tipo: "inversor", fabricante: "InverDemo", modelo: "ID-10K", potenciaKw: 10, custo: 7900, garantiaAnos: 10, fornecedor: "Distribuidora Fictícia" }),
    eq("demo-inv-50k", { tipo: "inversor", fabricante: "InverDemo", modelo: "ID-50K", potenciaKw: 50, custo: 26000, garantiaAnos: 10, fornecedor: "Distribuidora Fictícia" }),
    eq("demo-off-5k", { tipo: "inversor_offgrid", fabricante: "InverDemo", modelo: "ID-OFF-5K 48V", potenciaKw: 5, custo: 6800, garantiaAnos: 5, fornecedor: "Distribuidora Fictícia" }),
    eq("demo-bat-48", { tipo: "bateria", fabricante: "BatDemo", modelo: "LFP 48V 100Ah", capacidadeKwh: 4.8, tensaoV: 48, custo: 9500, garantiaAnos: 10, fornecedor: "Distribuidora Fictícia" }),
  ];
  const clientes: Cliente[] = [
    { id: "demo-cli-res", tipoPessoa: "PF", nome: "Residência Exemplo (fictício)", documento: "000.000.000-00", cidade: "Manaus", uf: "AM", segmento: "residencial", telefone: "(92) 90000-0000", email: "cliente.residencial@exemplo.invalid", ficticio: true, criadoEm: agora },
    { id: "demo-cli-com", tipoPessoa: "PJ", nome: "Comércio Exemplo Ltda (fictício)", documento: "00.000.000/0001-00", cidade: "Manaus", uf: "AM", segmento: "comercial", ficticio: true, criadoEm: agora },
    { id: "demo-cli-rur", tipoPessoa: "PF", nome: "Sítio Exemplo (fictício)", cidade: "Presidente Figueiredo", uf: "AM", segmento: "rural", ficticio: true, criadoEm: agora },
  ];
  const sel = (id: string) => {
    const q = equipamentos.find((x) => x.id === id)!;
    return { catalogoId: q.id, descricao: `${q.fabricante} ${q.modelo}`, custo: q.custo, potenciaWp: q.potenciaWp, areaM2: q.areaM2, potenciaKw: q.potenciaKw, capacidadeKwh: q.capacidadeKwh, tensaoV: q.tensaoV, garantiaAnos: q.garantiaAnos };
  };
  const hsp = { hsp: [4.2, 4.3, 4.4, 4.3, 4.5, 4.8, 5.0, 5.3, 5.4, 5.1, 4.8, 4.4], fonte: "Valores ilustrativos (fictícios) para demonstração", referencia: "—", atualizadoEm: agora.slice(0, 10), ficticio: true };
  const tarifa = (te: number, tusd: number) => Math.round(((te + tusd) / (1 - 0.2 - 0.0108 - 0.0497)) * 1e4) / 1e4;
  const fioB = (f: number) => Math.round((f / (1 - 0.2 - 0.0108 - 0.0497)) * 1e4) / 1e4;
  const ano = new Date().getFullYear() + 1;
  const base = (tipo: "on_grid" | "off_grid"): EstadoProposta => {
    const e = estadoInicial(tipo, ano);
    const c = CONFIG_COMERCIAL_PADRAO;
    e.comercial = { percentuais: c.percentuais, parcelaServicos: c.parcelaServicos, margemDesejada: c.margemDesejada, margemMinima: c.margemMinima, contingencia: c.contingencia, comissoesFixas: 0, precoNegociado: null };
    e.premissas = { ...PREMISSAS_PADRAO };
    e.irradiacao = structuredClone(hsp);
    e.parametrosCustos = { ...CUSTOS_DEMO };
    e.custosKit = structuredClone(KIT_DEMO);
    return e;
  };
  const e1 = base("on_grid");
  e1.consumoMensal = [520, 480, 500, 510, 540, 560, 600, 620, 610, 590, 560, 540];
  e1.onGrid = { ...e1.onGrid, tipoLigacao: "bifasico", tarifaKwh: tarifa(0.39, 0.42), fioBKwh: fioB(0.2), cip: 25 };
  e1.equipamentos = { modulo: sel("demo-mod-585"), inversor: sel("demo-inv-5k") };
  const e2 = base("on_grid");
  e2.consumoMensal = [6200, 6000, 6400, 6500, 6800, 7000, 7200, 7300, 7100, 6900, 6700, 6500];
  e2.onGrid = { ...e2.onGrid, tipoLigacao: "trifasico", tarifaKwh: tarifa(0.37, 0.4), fioBKwh: fioB(0.19), cip: 120, simultaneidade: 0.55 };
  e2.equipamentos = { modulo: sel("demo-mod-610"), inversor: sel("demo-inv-50k") };
  // Valores de kit FICTÍCIOS (sem eles a proposta fica com pendência e não gera PDF).
  e1.custosKit!.valorKit = { valor: 2100, base: "kwp" };
  e2.custosKit!.valorKit = { valor: 1900, base: "kwp" };
  const e3 = base("off_grid");
  e3.offGrid = {
    ...e3.offGrid,
    custoEvitadoKwh: 2.8,
    cargas: [
      { nome: "Geladeira", quantidade: 1, potenciaW: 150, horasDia: 10, simultaneidade: 1, fatorPartida: 5, essencial: true, fracaoNoturna: 0.5 },
      { nome: "Freezer", quantidade: 1, potenciaW: 200, horasDia: 8, simultaneidade: 1, fatorPartida: 5, essencial: true, fracaoNoturna: 0.5 },
      { nome: "Iluminação LED", quantidade: 12, potenciaW: 10, horasDia: 6, simultaneidade: 1, fatorPartida: 1, essencial: true, fracaoNoturna: 1 },
      { nome: "Bomba d'água 1/2 cv", quantidade: 1, potenciaW: 370, horasDia: 1.5, simultaneidade: 1, fatorPartida: 4, essencial: false, fracaoNoturna: 0 },
      { nome: "TV e roteador", quantidade: 1, potenciaW: 120, horasDia: 6, simultaneidade: 1, fatorPartida: 1, essencial: false, fracaoNoturna: 0.8 },
    ],
  };
  e3.equipamentos = { modulo: sel("demo-mod-585"), inversor: sel("demo-off-5k"), bateria: sel("demo-bat-48") };
  e3.custosKit!.valorKit = { valor: 36900, base: "total" };
  const defs: [string, string, EstadoProposta, string, string][] = [
    ["demo-prop-1", "demo-cli-res", e1, "aprovada", "30 % de sinal na assinatura, 60 % na entrega dos equipamentos e 10 % após a homologação."],
    ["demo-prop-2", "demo-cli-com", e2, "negociacao", "Financiamento bancário ou 40 % de entrada + 3 parcelas."],
    ["demo-prop-3", "demo-cli-rur", e3, "rascunho", "À vista com 5 % de desconto ou cartão em até 10x."],
  ];
  const a = new Date().getFullYear();
  const propostas: Proposta[] = defs.map(([id, cli, e, status, cond], i) => ({
    id,
    codigo: `3L-${a}-${String(i + 1).padStart(4, "0")}`,
    clienteId: cli,
    titulo: "Proposta demonstrativa (fictícia)",
    estado: e,
    resumo: resumir(calcularProposta(e)),
    statusComercial: status,
    condicoes: cond,
    validadeDias: 15,
    observacoes: "",
    ficticio: true,
    criadoEm: agora,
    atualizadoEm: agora,
    versao: 1,
  }));
  return { equipamentos, clientes, propostas, custos: { valores: CUSTOS_DEMO, kit: KIT_DEMO, origem: "demonstracao" as const, atualizadoEm: agora } };
}
