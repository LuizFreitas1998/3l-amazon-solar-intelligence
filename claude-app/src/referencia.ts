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
const invs = (tipo: TipoEquip, grupo: string, kws: number[], nome: string): ItemRef[] =>
  kws.map((k) => ({ id: `ref-${tipo}-${k}`, tipo, grupo, descricao: `${nome} ${String(k).replace(".", ",")} kW`, potenciaKw: k }));

export const REFERENCIA: ItemRef[] = [
  ...mods("Módulos compactos (cerca de 1,72 × 1,13 m, 1,95 m²)", 1.95, [400, 410, 420, 430, 440, 450, 460]),
  ...mods("Módulos 144 células (cerca de 2,28 × 1,13 m, 2,58 m²)", 2.58, [530, 540, 545, 550, 555, 560, 570, 575, 580, 585, 590]),
  ...mods("Módulos 2,38 × 1,13 m (2,70 m²)", 2.7, [600, 605, 610, 615, 620, 625, 630]),
  ...mods("Módulos grandes (cerca de 2,38 × 1,30 m, 3,11 m²)", 3.11, [650, 660, 670, 680, 690, 700, 710, 720]),
  ...invs("inversor", "Inversores monofásicos (On Grid)", [1.5, 2, 3, 3.6, 4, 4.6, 5, 6, 7, 8, 10], "Inversor On Grid"),
  ...invs("inversor", "Inversores trifásicos (On Grid)", [5, 6, 8, 10, 12, 15, 17, 20, 25, 30, 33, 36, 40, 50, 60, 75, 100, 110, 125, 150], "Inversor On Grid trifásico"),
  ...invs("inversor_offgrid", "Inversores Off Grid / híbridos", [1, 1.5, 2, 3, 3.6, 4, 5, 6, 8, 10, 12, 15], "Inversor Off Grid"),
  { id: "ref-bat-lfp-12-100", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 12,8 V 100 Ah (1,28 kWh)", capacidadeKwh: 1.28, tensaoV: 12.8 },
  { id: "ref-bat-lfp-24-100", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 25,6 V 100 Ah (2,56 kWh)", capacidadeKwh: 2.56, tensaoV: 25.6 },
  { id: "ref-bat-lfp-48-50", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 50 Ah (2,56 kWh)", capacidadeKwh: 2.56, tensaoV: 51.2 },
  { id: "ref-bat-lfp-48-100", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 100 Ah (5,12 kWh)", capacidadeKwh: 5.12, tensaoV: 51.2 },
  { id: "ref-bat-lfp-48-200", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 200 Ah (10,24 kWh)", capacidadeKwh: 10.24, tensaoV: 51.2 },
  { id: "ref-bat-lfp-48-280", tipo: "bateria", grupo: "Baterias de lítio (LiFePO4)", descricao: "Bateria LiFePO4 51,2 V 280 Ah (14,3 kWh)", capacidadeKwh: 14.34, tensaoV: 51.2 },
  { id: "ref-bat-pb-12-100", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Bateria estacionária 12 V 100 Ah (1,2 kWh)", capacidadeKwh: 1.2, tensaoV: 12 },
  { id: "ref-bat-pb-12-150", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Bateria estacionária 12 V 150 Ah (1,8 kWh)", capacidadeKwh: 1.8, tensaoV: 12 },
  { id: "ref-bat-pb-12-220", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Bateria estacionária 12 V 220 Ah (2,64 kWh)", capacidadeKwh: 2.64, tensaoV: 12 },
  { id: "ref-bat-pb-2-1000", tipo: "bateria", grupo: "Baterias estacionárias de chumbo", descricao: "Célula estacionária OPzS 2 V 1.000 Ah (2,0 kWh)", capacidadeKwh: 2, tensaoV: 2 },
];

export const grupos = (tipo: TipoEquip) => {
  const m = new Map<string, ItemRef[]>();
  for (const r of REFERENCIA.filter((x) => x.tipo === tipo)) m.set(r.grupo, [...(m.get(r.grupo) ?? []), r]);
  return [...m.entries()];
};
export const refPorId = (id: string) => REFERENCIA.find((r) => r.id === id);
