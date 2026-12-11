/**
 * Dimensionamento Off Grid a partir do perfil de cargas (não do consumo da conta).
 */
import type { CalcStep } from "./finance";

export interface Carga {
  nome: string;
  quantidade: number;
  potenciaW: number;
  horasDia: number;
  /** Fator de simultaneidade da carga no pico (0 a 1). */
  simultaneidade: number;
  /** Corrente de partida como múltiplo da nominal (ex.: motor = 3 a 7). */
  fatorPartida: number;
  essencial: boolean;
  /** Fração do uso diário que ocorre à noite (sem sol). */
  fracaoNoturna: number;
}

export type TecnologiaBateria = "lifepo4" | "chumbo_acido" | "agm" | "gel";

export const TECNOLOGIAS_BATERIA: Record<
  TecnologiaBateria,
  { nome: string; dod: number; eficiencia: number; ciclos: number; cRateMax: number }
> = {
  lifepo4: { nome: "LiFePO4 (lítio ferro-fosfato)", dod: 0.9, eficiencia: 0.95, ciclos: 6000, cRateMax: 0.5 },
  chumbo_acido: { nome: "Chumbo-ácido estacionária", dod: 0.5, eficiencia: 0.85, ciclos: 1500, cRateMax: 0.1 },
  agm: { nome: "AGM", dod: 0.5, eficiencia: 0.85, ciclos: 1200, cRateMax: 0.2 },
  gel: { nome: "Gel", dod: 0.6, eficiencia: 0.85, ciclos: 1800, cRateMax: 0.15 },
};

export interface OffGridInput {
  cargas: Carga[];
  hspPiorMes: number;
  pr: number;
  diasAutonomia: number;
  tecnologia: TecnologiaBateria;
  /** Sobrescreve DoD e eficiência da tecnologia, se informados. */
  dod?: number;
  eficienciaDescarga?: number;
  tensaoBancoV: number; // 12, 24, 48...
  bateria: { capacidadeKwh: number; tensaoV: number };
  modulo: { potenciaWp: number };
  /** Potência contínua do inversor Off Grid disponível no catálogo (kW). */
  inversorKw: number;
  /** Capacidade de surto do inversor como múltiplo da nominal. */
  inversorSurto: number;
  /** Margem de segurança aplicada à potência do inversor. */
  margemInversor: number;
}

export interface OffGridResult {
  consumoDiarioKwh: number;
  consumoDiarioEssencialKwh: number;
  consumoNoturnoKwh: number;
  potenciaInstaladaW: number;
  potenciaSimultaneaW: number;
  potenciaPicoW: number;
  dod: number;
  eficiencia: number;
  capacidadeNominalKwh: number;
  capacidadeUtilKwh: number;
  baterias: { emSerie: number; strings: number; total: number; capacidadeTotalKwh: number };
  kwpNecessario: number;
  numeroModulos: number;
  kwpInstalado: number;
  geracaoDiariaPiorMes: number;
  inversores: number;
  potenciaInversorKw: number;
  correnteControladorA: number;
  correnteMaxDescargaA: number;
  correnteMaxCargaA: number;
  tempoRecargaH: number | null;
  necessitaGerador: boolean;
  alertas: string[];
  memoria: CalcStep[];
}

export function dimensionarOffGrid(i: OffGridInput): OffGridResult {
  if (!i.cargas.length) throw new Error("Cadastre ao menos uma carga: o Off Grid é dimensionado pelo perfil de cargas.");
  if (!(i.diasAutonomia > 0)) throw new Error("Informe os dias de autonomia.");
  if (!(i.hspPiorMes > 0)) throw new Error("Informe o HSP do pior mês.");
  const memoria: CalcStep[] = [];
  const alertas: string[] = [];
  const tec = TECNOLOGIAS_BATERIA[i.tecnologia];
  const dod = i.dod ?? tec.dod;
  const eff = i.eficienciaDescarga ?? tec.eficiencia;

  const energia = (c: Carga) => (c.quantidade * c.potenciaW * c.horasDia) / 1000;
  const consumo = i.cargas.reduce((a, c) => a + energia(c), 0);
  const consumoEss = i.cargas.filter((c) => c.essencial).reduce((a, c) => a + energia(c), 0);
  const noturno = i.cargas.reduce((a, c) => a + energia(c) * c.fracaoNoturna, 0);
  memoria.push({ label: "Consumo diário", formula: "Σ quantidade × potência × horas ÷ 1000", value: consumo, unit: "kWh/dia" });

  const instalada = i.cargas.reduce((a, c) => a + c.quantidade * c.potenciaW, 0);
  const simultanea = i.cargas.reduce((a, c) => a + c.quantidade * c.potenciaW * c.simultaneidade, 0);
  const maiorSurtoAdicional = Math.max(0, ...i.cargas.map((c) => c.potenciaW * (c.fatorPartida - 1)));
  const pico = simultanea + maiorSurtoAdicional;
  memoria.push({ label: "Potência simultânea máxima", formula: "Σ quantidade × potência × fator de simultaneidade", value: simultanea, unit: "W" });
  memoria.push({
    label: "Potência de pico (partida)",
    formula: "potência simultânea + maior acréscimo de partida de uma carga, potência × (fator de partida − 1)",
    value: pico,
    unit: "W",
  });

  const capNominal = (consumo * i.diasAutonomia) / (dod * eff);
  memoria.push({
    label: "Capacidade nominal das baterias",
    formula: `energia diária × ${i.diasAutonomia} dias ÷ (DoD ${dod} × eficiência ${eff})`,
    value: capNominal,
    unit: "kWh",
  });
  const emSerie = Math.max(1, Math.round(i.tensaoBancoV / i.bateria.tensaoV));
  if (Math.abs(emSerie * i.bateria.tensaoV - i.tensaoBancoV) > 0.01)
    alertas.push(`Tensão do banco (${i.tensaoBancoV} V) não é múltipla da tensão da bateria (${i.bateria.tensaoV} V).`);
  const kwhPorString = emSerie * i.bateria.capacidadeKwh;
  const strings = Math.max(1, Math.ceil(capNominal / kwhPorString));
  const capTotal = strings * kwhPorString;
  memoria.push({
    label: "Quantidade de baterias",
    formula: `${emSerie} em série × ⌈capacidade nominal ÷ ${kwhPorString.toFixed(2)} kWh por string⌉ strings`,
    value: emSerie * strings,
    unit: "un",
  });
  if (strings > 4 && i.tecnologia !== "lifepo4")
    alertas.push("Mais de 4 strings em paralelo de chumbo-ácido favorece desbalanceamento: considere baterias maiores ou lítio.");

  const kwp = consumo / (i.hspPiorMes * i.pr * eff);
  memoria.push({
    label: "Potência FV necessária",
    formula: "kWp = consumo diário ÷ (HSP do pior mês × PR × eficiência da bateria)",
    value: kwp,
    unit: "kWp",
  });
  const nMod = Math.max(1, Math.ceil((kwp * 1000) / i.modulo.potenciaWp));
  const kwpInst = (nMod * i.modulo.potenciaWp) / 1000;
  const gerPior = kwpInst * i.hspPiorMes * i.pr;

  const potInvNec = (simultanea * i.margemInversor) / 1000;
  const nInv = Math.max(1, Math.ceil(potInvNec / i.inversorKw));
  const potInv = nInv * i.inversorKw;
  memoria.push({
    label: "Potência do inversor",
    formula: `⌈potência simultânea × margem ${i.margemInversor} ÷ ${i.inversorKw} kW⌉ inversores`,
    value: potInv,
    unit: "kW",
  });
  if (pico / 1000 > potInv * i.inversorSurto)
    alertas.push(`Potência de pico (${(pico / 1000).toFixed(2)} kW) excede o surto do inversor (${(potInv * i.inversorSurto).toFixed(2)} kW).`);

  const corrCtrl = ((kwpInst * 1000) / i.tensaoBancoV) * 1.25;
  memoria.push({ label: "Corrente do controlador de carga", formula: "kWp × 1000 ÷ tensão do banco × 1,25", value: corrCtrl, unit: "A" });
  const corrDesc = (simultanea / i.tensaoBancoV) / eff;
  const corrCargaMax = ((capTotal * 1000) / i.tensaoBancoV) * tec.cRateMax;
  const capUtil = capTotal * dod;
  const potenciaCargaKw = Math.min(kwpInst * i.pr, (corrCargaMax * i.tensaoBancoV) / 1000);
  const tempoRecarga = potenciaCargaKw > 0 ? capUtil / potenciaCargaKw : null;
  memoria.push({
    label: "Tempo de recarga (sol pleno, sem carga)",
    formula: "capacidade útil ÷ min(kWp × PR, corrente máx. de carga × tensão)",
    value: tempoRecarga,
    unit: "h",
  });
  if (corrDesc > corrCargaMax * 2 && i.tecnologia !== "lifepo4")
    alertas.push("Corrente de descarga elevada para a tecnologia escolhida: verifique a taxa C do fabricante.");

  const saldoPior = gerPior * eff - consumo;
  const necessitaGerador = saldoPior < 0 || i.diasAutonomia < 1;
  if (necessitaGerador) alertas.push("Geração no pior mês não cobre o consumo diário: prever gerador auxiliar.");

  return {
    consumoDiarioKwh: consumo,
    consumoDiarioEssencialKwh: consumoEss,
    consumoNoturnoKwh: noturno,
    potenciaInstaladaW: instalada,
    potenciaSimultaneaW: simultanea,
    potenciaPicoW: pico,
    dod,
    eficiencia: eff,
    capacidadeNominalKwh: capNominal,
    capacidadeUtilKwh: capUtil,
    baterias: { emSerie, strings, total: emSerie * strings, capacidadeTotalKwh: capTotal },
    kwpNecessario: kwp,
    numeroModulos: nMod,
    kwpInstalado: kwpInst,
    geracaoDiariaPiorMes: gerPior,
    inversores: nInv,
    potenciaInversorKw: potInv,
    correnteControladorA: corrCtrl,
    correnteMaxDescargaA: corrDesc,
    correnteMaxCargaA: corrCargaMax,
    tempoRecargaH: tempoRecarga,
    necessitaGerador,
    alertas,
    memoria,
  };
}
