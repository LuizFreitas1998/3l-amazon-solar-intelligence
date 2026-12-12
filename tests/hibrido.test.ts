import { describe, expect, it } from "vitest";
import { dimensionarBackup } from "@/lib/engine/hibrido";
import { estadoInicial, calcularProposta, itensDoDimensionamento } from "@/lib/proposta";
import type { Carga } from "@/lib/engine/offgrid";

const carga = (p: Partial<Carga>): Carga => ({ nome: "c", quantidade: 1, potenciaW: 100, horasDia: 5, simultaneidade: 1, fatorPartida: 1, essencial: true, fracaoNoturna: 0.5, ...p });

describe("Híbrido: backup com baterias", () => {
  it("dimensiona o banco pelas cargas essenciais e horas de backup", () => {
    const r = dimensionarBackup({
      cargas: [carga({ nome: "geladeira", potenciaW: 150, fatorPartida: 4 }), carga({ nome: "iluminação", quantidade: 10, potenciaW: 10 }), carga({ nome: "ar", potenciaW: 1500, essencial: false })],
      horasBackup: 4,
      tecnologia: "lifepo4",
      tensaoBancoV: 48,
      bateria: { capacidadeKwh: 2.4, tensaoV: 48 },
      potenciaInversoresKw: 5,
      inversorSurto: 2,
      margemInversor: 1.25,
      kwpInstalado: 4.68,
      pr: 0.8,
    });
    expect(r.cargasConsideradas).toBe(2);
    expect(r.potenciaBackupW).toBe(250);
    expect(r.energiaBackupKwh).toBeCloseTo(1, 6);
    expect(r.capacidadeNominalKwh).toBeCloseTo(1 / (0.9 * 0.95), 6);
    expect(r.baterias).toEqual({ emSerie: 1, strings: 1, total: 1, capacidadeTotalKwh: 2.4 });
    expect(r.autonomiaRealH).toBeGreaterThanOrEqual(4);
    expect(r.alertas).toEqual([]);
  });
  it("avisa quando as cargas passam da potência dos inversores", () => {
    const r = dimensionarBackup({ cargas: [carga({ potenciaW: 6000 })], horasBackup: 2, tecnologia: "lifepo4", tensaoBancoV: 48, bateria: { capacidadeKwh: 5, tensaoV: 48 }, potenciaInversoresKw: 5, inversorSurto: 2, margemInversor: 1.25, kwpInstalado: 5, pr: 0.8 });
    expect(r.alertas.join(" ")).toMatch(/inversores híbridos somam/);
  });
  it("proposta híbrida: módulos pelo consumo, baterias no kit e na viabilidade", () => {
    const e = estadoInicial("hibrido", 2027, "metalico");
    expect(e.telhado).toBe("metalico");
    e.irradiacao.hsp = Array(12).fill(4.5);
    e.consumoMensal = Array(12).fill(500);
    e.equipamentos.modulo = { descricao: "Módulo teste", custo: 700, potenciaWp: 585, areaM2: 2.6 };
    e.equipamentos.inversor = { descricao: "Inversor híbrido teste", custo: 9000, potenciaKw: 5 };
    e.onGrid.tarifaKwh = 1.1;
    e.onGrid.fioBKwh = 0.25;
    e.parametrosCustos = { ...e.parametrosCustos, estruturaPorModulo: 120, maoDeObraPorKwp: 450, engenhariaFixa: 900 };
    expect(calcularProposta(e).erros.join(" ")).toMatch(/bateria/);
    e.equipamentos.bateria = { descricao: "Bateria teste", custo: 6000, capacidadeKwh: 5, tensaoV: 48 };
    expect(calcularProposta(e).erros.join(" ")).toMatch(/cargas de backup/);
    e.offGrid.cargas = [carga({ potenciaW: 800 })];
    const r = calcularProposta(e);
    expect(r.erros).toEqual([]);
    const og = estadoInicial("on_grid", 2027);
    Object.assign(og, { ...e, tipo: "on_grid" });
    const rOg = calcularProposta(og);
    expect(r.kwp).toBeCloseTo(rOg.kwp, 6);
    expect(r.hibrido!.baterias.total).toBe(1);
    expect(r.precificacao!.precoFinal).toBeGreaterThan(rOg.precificacao!.precoFinal);
    expect(itensDoDimensionamento(e, r).some((i) => i.descricao.startsWith("Bateria"))).toBe(true);
  });
});

describe("estimativa antes dos equipamentos", () => {
  it("consumo e HSP bastam para potência e geração; com equipamentos o número fica próximo", () => {
    const e = estadoInicial("on_grid", 2027);
    e.irradiacao.hsp = Array(12).fill(4.5);
    e.consumoMensal = Array(12).fill(600);
    const r = calcularProposta(e);
    expect(r.estimativa).toBe(true);
    expect(r.erros.length).toBeGreaterThan(0);
    expect(r.kwp).toBeGreaterThan(4);
    expect(r.geracaoMensal.every((g) => g > 0)).toBe(true);
    e.equipamentos.modulo = { descricao: "M", custo: 0, potenciaWp: 585, areaM2: 2.6 };
    e.equipamentos.inversor = { descricao: "I", custo: 0, potenciaKw: 5 };
    const r2 = calcularProposta(e);
    expect(r2.estimativa).toBeUndefined();
    expect(r2.onGrid!.kwpNecessario).toBeCloseTo(r.kwp, 6);
  });
  it("sem consumo não estima", () => {
    const e = estadoInicial("on_grid", 2027);
    e.irradiacao.hsp = Array(12).fill(4.5);
    expect(calcularProposta(e).kwp).toBe(0);
  });
});
