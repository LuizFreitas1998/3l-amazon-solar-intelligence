/**
 * Geração automática da lista de materiais (BOM) e da composição de custos a partir do dimensionamento.
 * Custos unitários vêm do banco de equipamentos; os demais são parâmetros editáveis da empresa.
 */
import type { ItemCusto } from "./pricing";

export interface ParametrosCustos {
  estruturaPorModulo: number; // R$/módulo
  caboSolarPorModulo: number; // metros por módulo
  precoCaboSolarM: number; // R$/m
  conectoresPorModulo: number; // pares MC4 por módulo
  precoConectorPar: number;
  protecaoDcPorInversor: number; // string box / DPS DC, R$
  materiaisAcPorKwp: number; // R$/kWp (cabos AC, disjuntores, DPS, quadro)
  monitoramento: number; // R$ por inversor
  engenhariaFixa: number; // projeto, ART, homologação: parcela fixa
  engenhariaPorKwp: number;
  maoDeObraPorKwp: number;
  mobilizacao: number;
  fretePctKit: number;
  seguroPctKit: number;
  administrativoPctDireto: number;
  garantiaPctKit: number;
}

export const PARAMETROS_CUSTOS_PADRAO: ParametrosCustos = {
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

export interface EquipamentoBOM {
  descricao: string;
  quantidade: number;
  custoUnitario: number;
}

export function gerarItensOnGrid(args: {
  kwp: number;
  modulos: EquipamentoBOM;
  inversores: EquipamentoBOM;
  baterias?: EquipamentoBOM;
  p: ParametrosCustos;
}): ItemCusto[] {
  const { kwp, p } = args;
  const nMod = args.modulos.quantidade;
  const nInv = args.inversores.quantidade;
  const itens: ItemCusto[] = [
    { categoria: "kit", descricao: args.modulos.descricao, quantidade: nMod, unidade: "un", custoUnitario: args.modulos.custoUnitario },
    { categoria: "kit", descricao: args.inversores.descricao, quantidade: nInv, unidade: "un", custoUnitario: args.inversores.custoUnitario },
  ];
  if (args.baterias && args.baterias.quantidade > 0)
    itens.push({ categoria: "kit", descricao: args.baterias.descricao, quantidade: args.baterias.quantidade, unidade: "un", custoUnitario: args.baterias.custoUnitario });
  itens.push(
    { categoria: "kit", descricao: "Estrutura de fixação", quantidade: nMod, unidade: "un", custoUnitario: p.estruturaPorModulo },
    { categoria: "materiais_dc", descricao: "Cabo solar 6 mm²", quantidade: Math.ceil(nMod * p.caboSolarPorModulo), unidade: "m", custoUnitario: p.precoCaboSolarM },
    { categoria: "materiais_dc", descricao: "Conectores MC4 (par)", quantidade: Math.ceil(nMod * p.conectoresPorModulo) + 2, unidade: "par", custoUnitario: p.precoConectorPar },
    { categoria: "materiais_dc", descricao: "Proteções DC (string box/DPS)", quantidade: nInv, unidade: "un", custoUnitario: p.protecaoDcPorInversor },
    { categoria: "materiais_ac", descricao: "Materiais AC (cabos, disjuntores, DPS, quadro)", quantidade: round2(kwp), unidade: "kWp", custoUnitario: p.materiaisAcPorKwp },
  );
  if (p.monitoramento > 0) itens.push({ categoria: "kit", descricao: "Sistema de monitoramento", quantidade: nInv, unidade: "un", custoUnitario: p.monitoramento });
  const kit = itens.filter((i) => i.categoria === "kit").reduce((a, i) => a + i.quantidade * i.custoUnitario, 0);
  itens.push(
    { categoria: "engenharia", descricao: "Projeto, ART e homologação (parcela fixa)", quantidade: 1, unidade: "vb", custoUnitario: p.engenhariaFixa },
    { categoria: "engenharia", descricao: "Engenharia por kWp", quantidade: round2(kwp), unidade: "kWp", custoUnitario: p.engenhariaPorKwp },
    { categoria: "execucao", descricao: "Mão de obra de instalação", quantidade: round2(kwp), unidade: "kWp", custoUnitario: p.maoDeObraPorKwp },
    { categoria: "execucao", descricao: "Mobilização e desmobilização", quantidade: 1, unidade: "vb", custoUnitario: p.mobilizacao },
    { categoria: "frete", descricao: "Frete do kit", quantidade: 1, unidade: "vb", custoUnitario: round2(kit * p.fretePctKit) },
    { categoria: "seguros", descricao: "Seguro de transporte e obra", quantidade: 1, unidade: "vb", custoUnitario: round2(kit * p.seguroPctKit) },
    { categoria: "garantia", descricao: "Reserva de garantia", quantidade: 1, unidade: "vb", custoUnitario: round2(kit * p.garantiaPctKit) },
  );
  const direto = itens.filter((i) => ["kit", "materiais_ac", "materiais_dc", "engenharia", "execucao", "frete"].includes(i.categoria)).reduce((a, i) => a + i.quantidade * i.custoUnitario, 0);
  itens.push({ categoria: "administrativo", descricao: "Despesas administrativas", quantidade: 1, unidade: "vb", custoUnitario: round2(direto * p.administrativoPctDireto) });
  return itens;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
