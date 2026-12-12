/**
 * Lista de referência por potência (sem marca e sem preço): ajuda a escolher rápido.
 * Áreas por formato típico de módulo; o custo é sempre informado pelo usuário.
 */
import type { TipoEquip } from "./store";

export interface ItemRef {
  id: string;
  tipo: TipoEquip;
  grupo: string;
  descricao: string;
  potenciaWp?: number;
  areaM2?: number;
  potenciaKw?: number;
  capacidadeKwh?: number;
  tensaoV?: number;
}

const mods = (grupo: string, area: number, pots: number[]): ItemRef[] =>
  pots.map((w) => ({ id: `ref-mod-${w}`, tipo: "modulo", grupo, descricao: `Módulo fotovoltaico ${w} Wp`, potenciaWp: w, areaM2: area }));
const invs = (tipo: TipoEquip, grupo: string, kws: number[], nome: string, chave = ""): ItemRef[] =>
  kws.map((k) => ({ id: `ref-${tipo}${chave}-${k}`, tipo, grupo, descricao: `${nome} ${String(k).replace(".", ",")} kW`, potenciaKw: k }));

const bats = (grupo: string, prefixo: string, nome: string, itens: [number, number][]): ItemRef[] =>
  itens.map(([v, ah]) => {
    const kwh = Math.round(v * ah) / 1000;
    return { id: `ref-bat-${prefixo}-${v}-${ah}`, tipo: "bateria", grupo, descricao: `${nome} ${String(v).replace(".", ",")} V ${ah.toLocaleString("pt-BR")} Ah (${kwh.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kWh)`, capacidadeKwh: kwh, tensaoV: v };
  });

export const REFERENCIA: ItemRef[] = [
  ...mods("Módulos pequenos (cerca de 1,76 × 1,05 m, 1,85 m²)", 1.85, [330, 340, 350, 360, 370, 380, 390]),
  ...mods("Módulos compactos (cerca de 1,72 × 1,13 m, 1,95 m²)", 1.95, [400, 410, 420, 430, 440, 450, 460]),
  ...mods("Módulos 144 células (cerca de 2,28 × 1,13 m, 2,58 m²)", 2.58, [530, 540, 545, 550, 555, 560, 570, 575, 580, 585, 590]),
  ...mods("Módulos 2,38 × 1,13 m (2,70 m²)", 2.7, [600, 605, 610, 615, 620, 625, 630]),
  ...mods("Módulos grandes (cerca de 2,38 × 1,30 m, 3,11 m²)", 3.11, [650, 660, 670, 680, 690, 700, 710, 720]),
  ...invs("inversor", "Inversores monofásicos (On Grid)", [1.5, 2, 3, 3.6, 4, 4.6, 5, 6, 7, 8, 10], "Inversor On Grid"),
  ...invs("inversor", "Microinversores (On Grid)", [0.5, 0.6, 0.8, 1, 1.2, 1.5, 1.6, 2, 2.25, 2.5], "Microinversor", "-micro"),
  ...invs("inversor", "Inversores monofásicos 220 V maiores (On Grid)", [12, 15], "Inversor On Grid monofásico", "-mono"),
  ...invs("inversor", "Inversores trifásicos (On Grid)", [5, 6, 8, 10, 12, 15, 17, 20, 25, 30, 33, 36, 40, 50, 60, 75, 80, 100, 110, 125, 136, 150, 175, 200, 250, 320], "Inversor On Grid trifásico", "-tri"),
  ...invs("inversor_offgrid", "Inversores Off Grid", [0.6, 1, 1.5, 2, 3, 3.6, 4, 5, 6, 8, 10, 12, 15], "Inversor Off Grid"),
  ...invs("inversor_offgrid", "Inversores híbridos monofásicos", [3, 3.6, 5, 6, 8, 10, 12], "Inversor híbrido monofásico", "-hib1"),
  ...invs("inversor_offgrid", "Inversores híbridos trifásicos", [5, 6, 8, 10, 12, 15, 20, 25, 30, 50], "Inversor híbrido trifásico", "-hib3"),
  ...bats("Baterias de lítio baixa tensão em rack (LiFePO4 48 V)", "rack", "Módulo de bateria LiFePO4 rack", [[51.2, 150], [51.2, 300], [51.2, 314]]),
  ...bats("Baterias de lítio alta tensão (empilháveis)", "hv", "Banco de baterias alta tensão", [[204.8, 50], [256, 50], [307.2, 50], [358.4, 50], [409.6, 50], [512, 50], [512, 100]]),
  { id: "ref-bat-lfp-12-100", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 12,8 V 100 Ah (1,28 kWh)", capacidadeKwh: 1.28, tensaoV: 12.8 },
  { id: "ref-bat-lfp-24-100", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 25,6 V 100 Ah (2,56 kWh)", capacidadeKwh: 2.56, tensaoV: 25.6 },
  { id: "ref-bat-lfp-48-50", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 50 Ah (2,56 kWh)", capacidadeKwh: 2.56, tensaoV: 51.2 },
  { id: "ref-bat-lfp-48-100", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 100 Ah (5,12 kWh)", capacidadeKwh: 5.12, tensaoV: 51.2 },
  { id: "ref-bat-lfp-48-200", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 200 Ah (10,24 kWh)", capacidadeKwh: 10.24, tensaoV: 51.2 },
  { id: "ref-bat-lfp-48-280", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 280 Ah (14,3 kWh)", capacidadeKwh: 14.34, tensaoV: 51.2 },
  ...bats("Baterias estacionárias de chumbo", "pb", "Bateria estacionária", [[12, 40], [12, 60], [12, 80]]),
  { id: "ref-bat-pb-12-100", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Bateria estacionária 12 V 100 Ah (1,2 kWh)", capacidadeKwh: 1.2, tensaoV: 12 },
  { id: "ref-bat-pb-12-150", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Bateria estacionária 12 V 150 Ah (1,8 kWh)", capacidadeKwh: 1.8, tensaoV: 12 },
  { id: "ref-bat-pb-12-220", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Bateria estacionária 12 V 220 Ah (2,64 kWh)", capacidadeKwh: 2.64, tensaoV: 12 },
  ...bats("Baterias estacionárias de chumbo", "opzv", "Célula estacionária OPzV", [[2, 500], [2, 800], [2, 1500], [2, 2000], [2, 3000]]),
  ...bats("Baterias estacionárias de chumbo", "pb", "Bateria estacionária", [[12, 240]]),
  { id: "ref-bat-pb-2-1000", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Célula estacionária OPzS 2 V 1.000 Ah (2,0 kWh)", capacidadeKwh: 2, tensaoV: 2 },
];

export const grupos = (tipo: TipoEquip) => {
  const m = new Map<string, ItemRef[]>();
  for (const r of REFERENCIA.filter((x) => x.tipo === tipo)) m.set(r.grupo, [...(m.get(r.grupo) ?? []), r]);
  return [...m.entries()];
};
export const refPorId = (id: string) => REFERENCIA.find((r) => r.id === id);
