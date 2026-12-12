/**
 * Híbrido: gerador conectado à rede (dimensionado pelo consumo, como o On Grid) com banco de
 * baterias que mantém as cargas de backup durante a falta de energia da rede.
 */
import type { CalcStep } from "./finance";
import { TECNOLOGIAS_BATERIA, type Carga, type TecnologiaBateria } from "./offgrid";

export interface BackupInput {
  /** Cargas atendidas na falta de rede (marque as essenciais; sem nenhuma marcada, entram todas). */
  cargas: Carga[];
  /** Horas de autonomia desejadas sem rede e sem sol. */
  horasBackup: number;
  tecnologia: TecnologiaBateria;
  tensaoBancoV: number;
  bateria: { capacidadeKwh: number; tensaoV: number };
  /** Potência total dos inversores híbridos do dimensionamento (kW). */
  potenciaInversoresKw: number;
  inversorSurto: number;
  margemInversor: number;
  /** Potência FV instalada e PR, para estimar o tempo de recarga. */
  kwpInstalado: number;
  pr: number;
}

export interface BackupResult {
  cargasConsideradas: number;
  potenciaBackupW: number;
  potenciaPicoW: number;
  energiaBackupKwh: number;
  dod: number;
  eficiencia: number;
  capacidadeNominalKwh: number;
  capacidadeUtilKwh: number;
  baterias: { emSerie: number; strings: number; total: number; capacidadeTotalKwh: number };
  autonomiaRealH: number;
  tempoRecargaH: number | null;
  alertas: string[];
  memoria: CalcStep[];
}

export function dimensionarBackup(i: BackupInput): BackupResult {
  if (!i.cargas.length) throw new Error("Cadastre as cargas de backup (aba Cargas): o banco de baterias do Híbrido é dimensionado por elas.");
  if (!(i.horasBackup > 0)) throw new Error("Informe as horas de autonomia do backup.");
  if (!(i.tensaoBancoV > 0)) throw new Error("Informe a tensão do banco de baterias.");
  const memoria: CalcStep[] = [];
  const alertas: string[] = [];
  const tec = TECNOLOGIAS_BATERIA[i.tecnologia];
  const dod = tec.dod;
  const eff = tec.eficiencia;

  const essenciais = i.cargas.filter((c) => c.essencial);
  const cargas = essenciais.length ? essenciais : i.cargas;
  if (!essenciais.length) alertas.push("Nenhuma carga marcada como essencial: o backup considerou todas as cargas.");
  const potencia = cargas.reduce((a, c) => a + c.quantidade * c.potenciaW * c.simultaneidade, 0);
  const surto = Math.max(0, ...cargas.map((c) => c.potenciaW * (c.fatorPartida - 1)));
  const pico = potencia + surto;
  memoria.push({ label: "Potência das cargas de backup", formula: "Σ quantidade × potência × fator de simultaneidade (cargas essenciais)", value: potencia, unit: "W" });

  const energia = (potencia * i.horasBackup) / 1000;
  memoria.push({ label: "Energia de backup", formula: `potência de backup × ${i.horasBackup} h ÷ 1000`, value: energia, unit: "kWh" });
  const capNominal = energia / (dod * eff);
  memoria.push({ label: "Capacidade nominal das baterias", formula: `energia de backup ÷ (DoD ${dod} × eficiência ${eff})`, value: capNominal, unit: "kWh" });

  const emSerie = Math.max(1, Math.round(i.tensaoBancoV / i.bateria.tensaoV));
  if (Math.abs(emSerie * i.bateria.tensaoV - i.tensaoBancoV) > 0.01)
    alertas.push(`Tensão do banco (${i.tensaoBancoV} V) não é múltipla da tensão da bateria (${i.bateria.tensaoV} V).`);
  const kwhPorString = emSerie * i.bateria.capacidadeKwh;
  const strings = Math.max(1, Math.ceil(capNominal / kwhPorString));
  const capTotal = strings * kwhPorString;
  memoria.push({ label: "Quantidade de baterias", formula: `${emSerie} em série × ⌈capacidade nominal ÷ ${kwhPorString.toFixed(2)} kWh por string⌉ strings`, value: emSerie * strings, unit: "un" });
  const capUtil = capTotal * dod;
  const autonomia = potencia > 0 ? (capUtil * eff * 1000) / potencia : 0;
  memoria.push({ label: "Autonomia com o banco escolhido", formula: "capacidade útil × eficiência ÷ potência de backup", value: autonomia, unit: "h" });

  const necInv = (potencia * i.margemInversor) / 1000;
  if (necInv > i.potenciaInversoresKw)
    alertas.push(`As cargas de backup pedem ${necInv.toFixed(2)} kW (com margem) e os inversores híbridos somam ${i.potenciaInversoresKw.toFixed(2)} kW: reduza as cargas ou escolha um inversor maior.`);
  if (pico / 1000 > i.potenciaInversoresKw * i.inversorSurto)
    alertas.push(`Potência de partida (${(pico / 1000).toFixed(2)} kW) excede o surto dos inversores (${(i.potenciaInversoresKw * i.inversorSurto).toFixed(2)} kW).`);
  if (strings > 4 && i.tecnologia !== "lifepo4") alertas.push("Mais de 4 strings em paralelo de chumbo-ácido favorece desbalanceamento: considere baterias maiores ou lítio.");

  const potCarga = i.kwpInstalado * i.pr;
  const recarga = potCarga > 0 ? capUtil / potCarga : null;
  memoria.push({ label: "Tempo de recarga (sol pleno, sem carga)", formula: "capacidade útil ÷ (kWp × PR)", value: recarga, unit: "h" });

  return {
    cargasConsideradas: cargas.length,
    potenciaBackupW: potencia,
    potenciaPicoW: pico,
    energiaBackupKwh: energia,
    dod,
    eficiencia: eff,
    capacidadeNominalKwh: capNominal,
    capacidadeUtilKwh: capUtil,
    baterias: { emSerie, strings, total: emSerie * strings, capacidadeTotalKwh: capTotal },
    autonomiaRealH: autonomia,
    tempoRecargaH: recarga,
    alertas,
    memoria,
  };
}
