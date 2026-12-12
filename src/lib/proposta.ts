/**
 * Estado de uma proposta e cálculo completo (dimensionamento → BOM → precificação → viabilidade).
 * Puro e determinístico: roda no navegador (pré-visualização) e no servidor (valor oficial gravado).
 */
import { dimensionarOnGrid, percentualFioB, performanceRatio, DIAS_MES, PERDAS_PADRAO, DISPONIBILIDADE_KWH, type OnGridInput, type OnGridResult, type Perdas, type TipoLigacao, type Enquadramento } from "./engine/ongrid";
import { dimensionarOffGrid, TECNOLOGIAS_BATERIA, type Carga, type OffGridResult, type TecnologiaBateria } from "./engine/offgrid";
import { dimensionarBackup, type BackupResult } from "./engine/hibrido";
import { gerarItensOnGrid, gerarItensKit, parametrosCustosVazios, custosInstalacaoDefinidos, custosKitDefinidos, type ParametrosCustos, type CustosKit } from "./engine/bom";
import { precificar, type ItemCusto, type Percentual, type PrecificacaoResult } from "./engine/pricing";
import { analisarViabilidade, type ViabilidadeResult } from "./engine/viability";
import { validarEstado } from "./validacao-proposta";
import { CONFIG_COMERCIAL_PADRAO, PREMISSAS_PADRAO, type PremissasFinanceiras } from "./domain";

export interface EquipSel {
  id?: number;
  descricao: string;
  custo: number;
  potenciaWp?: number;
  areaM2?: number;
  potenciaKw?: number;
  capacidadeKwh?: number;
  tensaoV?: number;
  garantiaAnos?: number;
  /** Digitado à mão na proposta, sem vínculo com o banco de equipamentos. */
  manual?: boolean;
}

export type TipoSistema = "on_grid" | "off_grid" | "hibrido";
export const TIPOS_SISTEMA: Record<TipoSistema, { nome: string; descricao: string }> = {
  on_grid: { nome: "On Grid", descricao: "On Grid (conectado à rede)" },
  off_grid: { nome: "Off Grid", descricao: "Off Grid (isolado, com baterias)" },
  hibrido: { nome: "Híbrido", descricao: "Híbrido (rede + baterias de backup)" },
};
export const nomeTipoSistema = (t: string) => TIPOS_SISTEMA[t as TipoSistema]?.nome ?? t;

export type TipoTelhado = "ceramico" | "fibrocimento" | "metalico" | "laje" | "solo" | "carport" | "outro";
export const TELHADOS: Record<TipoTelhado, string> = {
  ceramico: "Cerâmico (telha colonial/portuguesa)",
  fibrocimento: "Fibrocimento",
  metalico: "Metálico (telha trapezoidal/zipada)",
  laje: "Laje",
  solo: "Solo",
  carport: "Carport / garagem",
  outro: "Outro",
};
export const nomeTelhado = (t?: string) => (t ? (TELHADOS[t as TipoTelhado] ?? t) : "");

export interface ItemKit {
  descricao: string;
  quantidade: number;
  unidade?: string;
}

export interface CotacaoKit {
  fornecedor: string;
  /** Custo do kit em R$; null = não informado. */
  valor: number | null;
  /** De onde veio: opção de orçamento, item de kit do catálogo ou valor digitado. */
  origem: string;
  referencia?: string;
  /** Data da consulta ao fornecedor (ISO), quando conhecida. */
  consultadoEm?: string;
  precoConfirmado?: boolean;
  /** Composição do kit que aparece na proposta comercial (sem preços). */
  itens?: ItemKit[];
  escolhida?: boolean;
  escolhidaEm?: string;
}

export interface EstadoProposta {
  tipo: TipoSistema;
  /** Tipo de telhado/estrutura onde o sistema será instalado. */
  telhado?: TipoTelhado;
  /** Híbrido: autonomia do banco de baterias para as cargas de backup (usa offGrid.cargas, tecnologia e tensão). */
  hibrido?: { horasBackup: number };
  irradiacao: { hsp: number[]; fonte: string; referencia: string; atualizadoEm: string; ficticio?: boolean };
  consumoMensal: number[];
  onGrid: {
    perdas: Perdas;
    percentualCompensacao: number;
    tipoLigacao: TipoLigacao;
    descontarDisponibilidade: boolean;
    relacaoDcAcAlvo: number;
    fatorOcupacaoArea: number;
    simultaneidade: number;
    tarifaKwh: number;
    fioBKwh: number;
    cip: number;
    enquadramento: Enquadramento;
    anoInicio: number;
  };
  offGrid: {
    cargas: Carga[];
    diasAutonomia: number;
    tecnologia: TecnologiaBateria;
    tensaoBancoV: number;
    inversorSurto: number;
    margemInversor: number;
    /** Custo da alternativa evitada (ex.: gerador a diesel), R$/kWh, para a viabilidade. */
    custoEvitadoKwh: number;
  };
  equipamentos: { modulo: EquipSel; inversor: EquipSel; bateria?: EquipSel };
  /** Kit escolhido como base do dimensionamento: quantidades de módulos e inversores do próprio kit (On Grid e Híbrido). */
  kitSistema?: { chave: string; fornecedor: string; nome: string; modulos: number; inversores: number; automatico?: boolean };
  /** O usuário tirou o kit: a plataforma não escolhe outro sozinha. */
  semKitAutomatico?: boolean;
  parametrosCustos: ParametrosCustos;
  /** Modelo de custos por kit (valor do kit e serviços informados direto). Ausente: modelo detalhado. */
  custosKit?: CustosKit;
  /** Cotações do kit por fornecedor (ex.: Aldo Solar × Belenus × Fotus) e a escolhida para o Valor do Kit. */
  cotacoesKit?: CotacaoKit[];
  itensAdicionais: ItemCusto[];
  comercial: {
    percentuais: Percentual[];
    parcelaServicos: number;
    margemDesejada: number;
    margemMinima: number;
    contingencia: number;
    comissoesFixas: number;
    precoNegociado?: number | null;
  };
  premissas: PremissasFinanceiras;
}

/** Equipamentos principais vindos do dimensionamento (quando o kit não traz composição própria). */
export function itensDoDimensionamento(e: EstadoProposta, r: { onGrid?: OnGridResult; offGrid?: OffGridResult; hibrido?: BackupResult }): ItemKit[] {
  const mod = e.equipamentos.modulo;
  const inv = e.equipamentos.inversor;
  const bat = e.equipamentos.bateria;
  const out: ItemKit[] = [];
  const nMod = r.onGrid?.numeroModulos ?? r.offGrid?.numeroModulos;
  const nInv = r.onGrid?.numeroInversores ?? r.offGrid?.inversores;
  const com = (pref: string, d: string, extra?: string) => `${/^\s*(m[oó]dulo|inversor|bateria|microinversor)/i.test(d) ? "" : `${pref} `}${d}${extra ? ` (${extra})` : ""}`;
  if (nMod && mod.descricao) out.push({ descricao: com("Módulo fotovoltaico", mod.descricao, mod.potenciaWp ? `${mod.potenciaWp} Wp` : undefined), quantidade: nMod, unidade: "un" });
  if (nInv && inv.descricao) out.push({ descricao: com("Inversor", inv.descricao, inv.potenciaKw ? `${String(inv.potenciaKw).replace(".", ",")} kW` : undefined), quantidade: nInv, unidade: "un" });
  const nBat = r.offGrid?.baterias.total ?? r.hibrido?.baterias.total;
  if (bat?.descricao && nBat) out.push({ descricao: com("Bateria", bat.descricao), quantidade: nBat, unidade: "un" });
  return out;
}

export interface ResultadoProposta {
  onGrid?: OnGridResult;
  offGrid?: OffGridResult;
  hibrido?: BackupResult;
  /** true: potência e geração estimadas só pelo consumo e HSP, antes de escolher os equipamentos. */
  estimativa?: boolean;
  kwp: number;
  geracaoMensal: number[];
  geracaoAnual: number;
  itens: ItemCusto[];
  precificacao?: PrecificacaoResult;
  viabilidade?: ViabilidadeResult;
  erros: string[];
  /** Avisos de conferência (não impedem o cálculo): resultado incomum que vale revisar. */
  avisos?: string[];
}

export function estadoInicial(tipo: TipoSistema, anoInicio: number, telhado?: TipoTelhado): EstadoProposta {
  return {
    tipo,
    ...(telhado ? { telhado } : {}),
    ...(tipo === "hibrido" ? { hibrido: { horasBackup: 4 } } : {}),
    irradiacao: { hsp: Array(12).fill(0), fonte: "", referencia: "", atualizadoEm: "" },
    consumoMensal: Array(12).fill(0),
    onGrid: {
      perdas: { ...PERDAS_PADRAO },
      percentualCompensacao: 1,
      tipoLigacao: "bifasico",
      descontarDisponibilidade: true,
      relacaoDcAcAlvo: 1.2,
      fatorOcupacaoArea: 1.15,
      simultaneidade: 0.3,
      tarifaKwh: 0,
      fioBKwh: 0,
      cip: 0,
      enquadramento: "GD2",
      anoInicio,
    },
    offGrid: { cargas: [], diasAutonomia: 2, tecnologia: "lifepo4", tensaoBancoV: 48, inversorSurto: 2, margemInversor: 1.25, custoEvitadoKwh: 0 },
    equipamentos: { modulo: { descricao: "", custo: 0, potenciaWp: 0, areaM2: 0 }, inversor: { descricao: "", custo: 0, potenciaKw: 0 } },
    parametrosCustos: parametrosCustosVazios(),
    itensAdicionais: [],
    comercial: {
      percentuais: CONFIG_COMERCIAL_PADRAO.percentuais,
      parcelaServicos: CONFIG_COMERCIAL_PADRAO.parcelaServicos,
      margemDesejada: CONFIG_COMERCIAL_PADRAO.margemDesejada,
      margemMinima: CONFIG_COMERCIAL_PADRAO.margemMinima,
      contingencia: CONFIG_COMERCIAL_PADRAO.contingencia,
      comissoesFixas: 0,
      precoNegociado: null,
    },
    premissas: { ...PREMISSAS_PADRAO },
  };
}

function capturar<T>(erros: string[], f: () => T): T | undefined {
  try {
    return f();
  } catch (e) {
    erros.push(e instanceof Error ? e.message : String(e));
    return undefined;
  }
}

/** `somenteTecnico`: para perfis sem acesso a custos, para após a lista de materiais (preço vem do servidor). */
export function calcularProposta(e: EstadoProposta, opcoes: { somenteTecnico?: boolean } = {}): ResultadoProposta {
  const erros: string[] = [];
  const out: ResultadoProposta = { kwp: 0, geracaoMensal: Array(12).fill(0), geracaoAnual: 0, itens: [], erros };
  const invalidos = validarEstado(e);
  if (invalidos.length) {
    erros.push(...invalidos);
    return out;
  }
  const mod = e.equipamentos.modulo;
  const inv = e.equipamentos.inversor;
  // Módulo e inversor vêm do kit escolhido na aba Equipamentos.
  if (!mod.potenciaWp && !inv.potenciaKw && !mod.manual && !inv.manual)
    erros.push(e.tipo === "off_grid" || e.consumoMensal.some((c) => c > 0) ? "Selecione o kit do sistema na aba Equipamentos (ele define o módulo e o inversor)." : "Preencha o consumo (aba Dados e consumo) para a plataforma sugerir o kit de menor preço.");
  else {
    if (!mod.potenciaWp) erros.push(mod.manual ? "Informe a potência do módulo (Wp)." : "O kit escolhido não informa a potência do módulo (W) na composição: escolha outro kit ou corrija a composição no catálogo.");
    if (!inv.potenciaKw) erros.push(inv.manual ? "Informe a potência do inversor (kW)." : "O kit escolhido não informa a potência do inversor (kW) na composição: escolha outro kit ou corrija a composição no catálogo.");
  }
  if (mod.manual && mod.potenciaWp && !mod.areaM2) erros.push("Informe a área do módulo (m²).");
  for (const [n, q] of [["módulo", mod], ["inversor", inv], ["bateria", e.equipamentos.bateria]] as const)
    if (q?.manual && !q.descricao.trim()) erros.push(`Informe a descrição (fabricante e modelo) do ${n === "bateria" ? "banco de baterias" : n}.`);
  if (e.irradiacao.hsp.some((h) => !(h > 0))) erros.push("Informe os 12 valores de HSP (irradiação).");
  if (erros.length) {
    // Estimativa antecipada (On Grid/Híbrido): potência e geração só pelo consumo e pela irradiação.
    if (e.tipo !== "off_grid" && e.irradiacao.hsp.every((h) => h > 0) && e.consumoMensal.some((c) => c > 0)) {
      const D = DISPONIBILIDADE_KWH[e.onGrid.tipoLigacao];
      const base = e.onGrid.descontarDisponibilidade ? e.consumoMensal.reduce((a, c) => a + Math.max(c - D, 0), 0) : e.consumoMensal.reduce((a, c) => a + c, 0);
      const pr = performanceRatio(e.onGrid.perdas);
      const fator = e.irradiacao.hsp.reduce((a, h, m) => a + h * DIAS_MES[m], 0) * pr;
      const kwp = fator > 0 ? (base * e.onGrid.percentualCompensacao) / fator : 0;
      if (kwp > 0) {
        out.estimativa = true;
        out.kwp = kwp;
        out.geracaoMensal = e.irradiacao.hsp.map((h, m) => kwp * h * DIAS_MES[m] * pr);
        out.geracaoAnual = out.geracaoMensal.reduce((a, b) => a + b, 0);
      }
    }
    return out;
  }

  let nMod = 0;
  let nInv = 0;
  let nBat = 0;
  if (e.tipo !== "off_grid") {
    if (e.consumoMensal.every((c) => !c)) {
      erros.push("Informe o histórico de consumo (ou vincule uma conta validada).");
      return out;
    }
    const input: OnGridInput = {
      consumoMensal: e.consumoMensal,
      hsp: e.irradiacao.hsp,
      perdas: e.onGrid.perdas,
      percentualCompensacao: e.onGrid.percentualCompensacao,
      tipoLigacao: e.onGrid.tipoLigacao,
      descontarDisponibilidade: e.onGrid.descontarDisponibilidade,
      modulo: { potenciaWp: mod.potenciaWp!, areaM2: mod.areaM2 ?? (e.kitSistema ? 0 : 2.6) },
      inversor: { potenciaKw: inv.potenciaKw! },
      relacaoDcAcAlvo: e.onGrid.relacaoDcAcAlvo,
      fatorOcupacaoArea: e.onGrid.fatorOcupacaoArea,
      simultaneidade: e.onGrid.simultaneidade,
      tarifa: { tarifaKwh: e.onGrid.tarifaKwh, fioBKwh: e.onGrid.fioBKwh, cip: e.onGrid.cip },
      enquadramento: e.onGrid.enquadramento,
      anoInicio: e.onGrid.anoInicio,
      fioBPos2028: e.premissas.fioBPos2028,
      quantidadesFixas: e.kitSistema ? { modulos: e.kitSistema.modulos, inversores: e.kitSistema.inversores, origem: `${e.kitSistema.fornecedor}: ${e.kitSistema.nome}` } : undefined,
    };
    const r = capturar(erros, () => dimensionarOnGrid(input));
    if (!r) return out;
    out.onGrid = r;
    out.kwp = r.kwpInstalado;
    out.geracaoMensal = r.geracaoMensal;
    out.geracaoAnual = r.geracaoAnual;
    nMod = r.numeroModulos;
    nInv = r.numeroInversores;
    if (!(e.onGrid.tarifaKwh > 0)) erros.push("Informe a tarifa com tributos (R$/kWh) para calcular economia e viabilidade.");
    if (e.tipo === "hibrido") {
      const bat = e.equipamentos.bateria;
      if (!bat?.capacidadeKwh || !bat.tensaoV) {
        erros.push(bat?.manual ? "Informe a capacidade (kWh) e a tensão (V) da bateria." : "Selecione a bateria ou digite os dados manualmente.");
        return out;
      }
      const h = capturar(erros, () =>
        dimensionarBackup({
          cargas: e.offGrid.cargas,
          horasBackup: e.hibrido?.horasBackup ?? 0,
          tecnologia: e.offGrid.tecnologia,
          tensaoBancoV: e.offGrid.tensaoBancoV,
          bateria: { capacidadeKwh: bat.capacidadeKwh!, tensaoV: bat.tensaoV! },
          potenciaInversoresKw: r.numeroInversores * inv.potenciaKw!,
          inversorSurto: e.offGrid.inversorSurto,
          margemInversor: e.offGrid.margemInversor,
          kwpInstalado: r.kwpInstalado,
          pr: r.pr,
        }),
      );
      if (!h) return out;
      out.hibrido = h;
      nBat = h.baterias.total;
    }
  } else {
    const bat = e.equipamentos.bateria;
    if (!bat?.capacidadeKwh || !bat.tensaoV) {
      erros.push(bat?.manual ? "Informe a capacidade (kWh) e a tensão (V) da bateria." : "Selecione a bateria ou digite os dados manualmente.");
      return out;
    }
    const piorMes = Math.min(...e.irradiacao.hsp);
    const pr = (1 - e.onGrid.perdas.temperatura) * (1 - e.onGrid.perdas.sujeira) * (1 - e.onGrid.perdas.cabeamento) * (1 - e.onGrid.perdas.mismatch) * (1 - e.onGrid.perdas.sombreamento);
    const r = capturar(erros, () =>
      dimensionarOffGrid({
        cargas: e.offGrid.cargas,
        hspPiorMes: piorMes,
        pr,
        diasAutonomia: e.offGrid.diasAutonomia,
        tecnologia: e.offGrid.tecnologia,
        tensaoBancoV: e.offGrid.tensaoBancoV,
        bateria: { capacidadeKwh: bat.capacidadeKwh!, tensaoV: bat.tensaoV! },
        modulo: { potenciaWp: mod.potenciaWp! },
        inversorKw: inv.potenciaKw!,
        inversorSurto: e.offGrid.inversorSurto,
        margemInversor: e.offGrid.margemInversor,
      }),
    );
    if (!r) return out;
    out.offGrid = r;
    out.kwp = r.kwpInstalado;
    out.geracaoMensal = e.irradiacao.hsp.map((h, m) => r.kwpInstalado * h * DIAS_MES[m] * pr);
    out.geracaoAnual = out.geracaoMensal.reduce((a, b) => a + b, 0);
    nMod = r.numeroModulos;
    nInv = r.inversores;
    nBat = r.baterias.total;
  }

  const bom = {
    kwp: out.kwp,
    modulos: { descricao: mod.descricao, quantidade: nMod, custoUnitario: mod.custo },
    inversores: { descricao: inv.descricao, quantidade: nInv, custoUnitario: inv.custo },
    baterias: nBat ? { descricao: e.equipamentos.bateria!.descricao, quantidade: nBat, custoUnitario: e.equipamentos.bateria!.custo } : undefined,
    p: e.parametrosCustos,
  };
  out.itens = [...(e.custosKit ? gerarItensKit({ ...bom, kit: e.custosKit }) : gerarItensOnGrid(bom)), ...e.itensAdicionais];

  // Perfis sem acesso a custos recebem os parâmetros ocultos: o preço vem do servidor.
  if (opcoes.somenteTecnico) return out;
  const equipCusto: [string, EquipSel][] = [["módulo", mod], ["inversor", inv]];
  if (e.tipo !== "on_grid" && e.equipamentos.bateria) equipCusto.push(["bateria", e.equipamentos.bateria]);
  const kitInformado = !!e.custosKit && e.custosKit.valorKit.valor > 0;
  // No modelo por kit, o custo dos equipamentos vem só do kit escolhido (o de menor preço sugerido pela plataforma),
  // nunca do custo unitário de módulos e inversores.
  if (e.custosKit && !kitInformado) {
    erros.push("Custo do kit não definido: selecione o kit sugerido de menor preço na aba Equipamentos.");
    return out;
  }
  const semCusto = kitInformado ? [] : equipCusto.filter(([, q]) => !(q.custo > 0)).map(([n]) => n);
  if (semCusto.length) {
    erros.push(
      e.custosKit
        ? `Informe o valor do kit (aba Custos) ou o custo unitário de: ${semCusto.join(", ")}.`
        : `Informe o custo unitário de: ${semCusto.join(", ")} (aba Dimensionamento, ou cadastre o preço no banco de equipamentos).`,
    );
    return out;
  }
  if (e.custosKit && !custosKitDefinidos(e.custosKit)) {
    erros.push("Custos não definidos: informe o valor do kit e dos serviços na aba Custos ou em Configurações.");
    return out;
  }
  if (!e.custosKit && !custosInstalacaoDefinidos(e.parametrosCustos)) {
    erros.push("Custos de instalação não definidos: cadastre-os em Configurações → Custos de instalação (valem para novas propostas) ou na aba Composição de custos desta proposta.");
    return out;
  }
  out.precificacao = capturar(erros, () =>
    precificar({
      itens: out.itens,
      contingencia: e.comercial.contingencia,
      percentuais: e.comercial.percentuais,
      parcelaServicos: e.comercial.parcelaServicos,
      margemDesejada: e.comercial.margemDesejada,
      margemMinima: e.comercial.margemMinima,
      comissoesFixas: e.comercial.comissoesFixas,
      precoNegociado: e.comercial.precoNegociado ?? undefined,
      kwp: out.kwp,
    }),
  );
  if (!out.precificacao) return out;

  const p = e.premissas;
  const capex = out.precificacao.precoFinal;
  // Conferências que afetam a TIR e o payback (não impedem o preço, mas aparecem como pendência).
  const parcelaServ = e.comercial.parcelaServicos;
  if (parcelaServ <= 0 && e.comercial.percentuais.some((x) => x.base === "servicos" && x.aliquota > 0))
    out.precificacao.alertas.push("ISS e demais tributos sobre serviços não incidem porque a parcela faturada como serviço está em 0 % (aba Custos e preço).");
  if (e.tipo !== "on_grid" && nBat > 0 && !((e.equipamentos.bateria?.custo ?? 0) > 0))
    erros.push("Informe o custo unitário da bateria (aba Equipamentos): a troca das baterias ao fim da vida útil entra no fluxo de caixa da TIR e do payback.");
  if (e.tipo !== "off_grid") {
    if (!(e.onGrid.tarifaKwh > 0)) erros.push("Informe a tarifa com tributos (aba Dados e consumo) para calcular economia, TIR e payback.");
    else if (e.onGrid.enquadramento !== "GD1" && !(e.onGrid.fioBKwh > 0) && percentualFioB(e.onGrid.anoInicio, e.onGrid.enquadramento, p.fioBPos2028) > 0)
      erros.push("Informe a TUSD Fio B (aba Dados e consumo): sem ela a economia, a TIR e o payback ficam superestimados (Lei 14.300).");
  }
  const tecBat = TECNOLOGIAS_BATERIA[e.offGrid.tecnologia];
  // Híbrido: a bateria cicla só nas faltas de rede; a troca segue a vida útil típica (ciclos ÷ 365, limitada a 15 anos).
  const vidaBatHib = Math.min(15, Math.max(1, Math.round(tecBat.ciclos / 365)));
  if (e.tipo !== "off_grid" && e.onGrid.tarifaKwh > 0) {
    out.viabilidade = capturar(erros, () =>
      analisarViabilidade({
        capex,
        horizonteAnos: p.horizonteAnos,
        geracaoMensalAno1: out.geracaoMensal,
        consumoMensal: e.consumoMensal,
        tarifa: { tarifaKwh: e.onGrid.tarifaKwh, fioBKwh: e.onGrid.fioBKwh, cip: e.onGrid.cip },
        disponibilidadeKwh: DISPONIBILIDADE_KWH[e.onGrid.tipoLigacao],
        simultaneidade: e.onGrid.simultaneidade,
        enquadramento: e.onGrid.enquadramento,
        anoInicio: e.onGrid.anoInicio,
        fioBPos2028: p.fioBPos2028,
        reajusteTarifario: p.reajusteTarifario,
        inflacao: p.inflacao,
        tma: p.tma,
        degradacaoAnual: p.degradacaoAnual,
        degradacaoAno1: p.degradacaoAno1,
        opexAnualPct: p.opexAnualPct,
        substituicaoInversor: p.substituicaoInversorAno > 0 ? { ano: p.substituicaoInversorAno, custo: inv.custo * nInv || capex * p.substituicaoInversorPctCapex } : undefined,
        substituicaoBateria: nBat && vidaBatHib < p.horizonteAnos ? { ano: vidaBatHib, custo: (e.equipamentos.bateria?.custo ?? 0) * nBat } : undefined,
        valorResidualPct: p.valorResidualPct,
        fatorEmissaoTco2Mwh: p.fatorEmissaoTco2Mwh,
      }),
    );
  } else if (e.tipo === "off_grid" && e.offGrid.custoEvitadoKwh > 0 && out.offGrid) {
    const consumoMes = DIAS_MES.map((d) => out.offGrid!.consumoDiarioKwh * d);
    const tec = TECNOLOGIAS_BATERIA[e.offGrid.tecnologia];
    const vidaBat = Math.max(1, Math.round(tec.ciclos / 365));
    out.viabilidade = capturar(erros, () =>
      analisarViabilidade({
        capex,
        horizonteAnos: p.horizonteAnos,
        geracaoMensalAno1: out.geracaoMensal,
        consumoMensal: consumoMes,
        tarifa: { tarifaKwh: e.offGrid.custoEvitadoKwh, fioBKwh: 0, cip: 0 },
        disponibilidadeKwh: 0,
        simultaneidade: 1,
        enquadramento: "GD1",
        anoInicio: e.onGrid.anoInicio,
        fioBPos2028: 0,
        reajusteTarifario: p.reajusteTarifario,
        inflacao: p.inflacao,
        tma: p.tma,
        degradacaoAnual: p.degradacaoAnual,
        degradacaoAno1: p.degradacaoAno1,
        opexAnualPct: p.opexAnualPct,
        substituicaoInversor: p.substituicaoInversorAno > 0 ? { ano: p.substituicaoInversorAno, custo: inv.custo * nInv || capex * p.substituicaoInversorPctCapex } : undefined,
        substituicaoBateria: vidaBat < p.horizonteAnos ? { ano: vidaBat, custo: (e.equipamentos.bateria?.custo ?? 0) * nBat } : undefined,
        valorResidualPct: p.valorResidualPct,
        fatorEmissaoTco2Mwh: p.fatorEmissaoTco2Mwh,
      }),
    );
  }
  out.avisos = avisosDeConferencia(e, out);
  return out;
}

/** Sinais de que algum dado de entrada pode estar errado (o cálculo segue; quem decide é o usuário). */
function avisosDeConferencia(e: EstadoProposta, r: ResultadoProposta): string[] {
  const a: string[] = [];
  const br = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (e.tipo !== "off_grid") {
    const consumo = e.consumoMensal.reduce((x, y) => x + y, 0);
    if (consumo > 0 && r.geracaoAnual > 1.3 * consumo)
      a.push(`A geração (${br(r.geracaoAnual)} kWh/ano) é ${br((r.geracaoAnual / consumo) * 100)} % do consumo (${br(consumo)} kWh/ano): o excedente vira crédito que pode não ser aproveitado. Confira o kit e o consumo.`);
    if (e.onGrid.tarifaKwh > 0 && e.onGrid.tarifaKwh < 0.4)
      a.push(`Tarifa de R$ ${br(e.onGrid.tarifaKwh, 4)}/kWh parece baixa para a tarifa com tributos. Confira na aba Dados e consumo.`);
    if (e.onGrid.fioBKwh > 0 && e.onGrid.fioBKwh >= e.onGrid.tarifaKwh)
      a.push("A TUSD Fio B está igual ou maior que a tarifa: confira os dois valores na aba Dados e consumo.");
  }
  const v = r.viabilidade;
  if (v && (v.paybackSimples === null || (v.tir !== null && v.tir < 0)))
    a.push(`O investimento não se paga em ${e.premissas.horizonteAnos} anos (economia no 1º ano de R$ ${br(v.economiaAno1, 2)}). Confira tarifa, consumo e kit.`);
  return a;
}
