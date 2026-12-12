/**
 * Validação das entradas de uma proposta antes do cálculo.
 * Garante que nenhum valor vazio, negativo ou fora de faixa chegue ao motor
 * e produza resultado silenciosamente errado (NaN, Infinity ou preço distorcido).
 */
import type { EstadoProposta } from "./proposta";

type Faixa = { min?: number; max?: number; minExclusivo?: boolean; maxExclusivo?: boolean; inteiro?: boolean };

const PCT = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} %`;

export function validarEstado(e: EstadoProposta): string[] {
  const erros: string[] = [];
  const checar = (rotulo: string, v: unknown, f: Faixa, formato: (n: number) => string = (n) => n.toLocaleString("pt-BR")) => {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      erros.push(`${rotulo}: informe um número válido.`);
      return;
    }
    if (f.inteiro && !Number.isInteger(v)) erros.push(`${rotulo}: deve ser um número inteiro.`);
    if (f.min != null && (f.minExclusivo ? v <= f.min : v < f.min)) erros.push(`${rotulo}: deve ser ${f.minExclusivo ? "maior que" : "no mínimo"} ${formato(f.min)}.`);
    if (f.max != null && (f.maxExclusivo ? v >= f.max : v > f.max)) erros.push(`${rotulo}: deve ser ${f.maxExclusivo ? "menor que" : "no máximo"} ${formato(f.max)}.`);
  };
  const fracao = (rotulo: string, v: unknown, max = 1, maxExclusivo = false) => checar(rotulo, v, { min: 0, max, maxExclusivo }, PCT);
  const naoNeg = (rotulo: string, v: unknown) => checar(rotulo, v, { min: 0 });

  try {
    // Consumo e irradiação
    if (e.tipo !== "off_grid") e.consumoMensal.forEach((c, i) => naoNeg(`Consumo do mês ${i + 1} (kWh)`, c));

    // Equipamentos
    const { modulo, inversor, bateria } = e.equipamentos;
    naoNeg("Custo do módulo", modulo.custo);
    naoNeg("Custo do inversor", inversor.custo);
    if (modulo.potenciaWp != null && modulo.potenciaWp !== 0) checar("Potência do módulo (Wp)", modulo.potenciaWp, { min: 0, minExclusivo: true });
    if (inversor.potenciaKw != null && inversor.potenciaKw !== 0) checar("Potência do inversor (kW)", inversor.potenciaKw, { min: 0, minExclusivo: true });
    if (modulo.areaM2 != null && modulo.areaM2 !== 0) checar("Área do módulo (m²)", modulo.areaM2, { min: 0, minExclusivo: true });
    if (e.tipo !== "on_grid" && bateria) {
      naoNeg("Custo da bateria", bateria.custo);
      if (bateria.capacidadeKwh) checar("Capacidade da bateria (kWh)", bateria.capacidadeKwh, { min: 0, minExclusivo: true });
      if (bateria.tensaoV) checar("Tensão da bateria (V)", bateria.tensaoV, { min: 0, minExclusivo: true });
    }

    // Perdas e parâmetros técnicos
    const og = e.onGrid;
    const nomesPerdas: Record<string, string> = { temperatura: "temperatura", sujeira: "sujeira", sombreamento: "sombreamento", cabeamento: "cabeamento", inversor: "inversor", mismatch: "mismatch", indisponibilidade: "indisponibilidade" };
    for (const [k, v] of Object.entries(og.perdas)) fracao(`Perda por ${nomesPerdas[k] ?? k}`, v, 0.5);
    checar("Ano de início", og.anoInicio, { min: 2020, max: 2100, inteiro: true }, String);
    if (e.tipo !== "off_grid") {
      checar("Percentual de compensação", og.percentualCompensacao, { min: 0, minExclusivo: true, max: 2 }, PCT);
      checar("Relação DC/AC alvo", og.relacaoDcAcAlvo, { min: 0.5, max: 2 });
      checar("Fator de ocupação de área", og.fatorOcupacaoArea, { min: 1, max: 3 });
      fracao("Simultaneidade (autoconsumo)", og.simultaneidade);
      naoNeg("Tarifa com tributos (R$/kWh)", og.tarifaKwh);
      naoNeg("Fio B com tributos (R$/kWh)", og.fioBKwh);
      naoNeg("CIP / iluminação pública (R$)", og.cip);
    }
    if (e.tipo !== "on_grid") {
      const of = e.offGrid;
      if (e.tipo === "off_grid") checar("Dias de autonomia", of.diasAutonomia, { min: 0, max: 15 });
      else checar("Horas de backup", e.hibrido?.horasBackup ?? 0, { min: 0, max: 72 });
      checar("Tensão do banco (V)", of.tensaoBancoV, { min: 12, max: 1000 });
      checar("Fator de surto do inversor", of.inversorSurto, { min: 1, max: 10 });
      checar("Margem do inversor", of.margemInversor, { min: 1, max: 3 });
      naoNeg("Custo evitado (R$/kWh)", of.custoEvitadoKwh);
      of.cargas.forEach((c, i) => {
        const n = c.nome?.trim() || `Carga ${i + 1}`;
        checar(`${n}: quantidade`, c.quantidade, { min: 0, inteiro: true });
        naoNeg(`${n}: potência (W)`, c.potenciaW);
        checar(`${n}: horas por dia`, c.horasDia, { min: 0, max: 24 });
        fracao(`${n}: simultaneidade`, c.simultaneidade);
        checar(`${n}: fator de partida`, c.fatorPartida, { min: 1, max: 10 });
        fracao(`${n}: fração noturna`, c.fracaoNoturna);
      });
    }

    // Custos
    for (const [k, v] of Object.entries(e.parametrosCustos)) naoNeg(`Parâmetro de custo "${k}"`, v);
    if (e.custosKit) for (const [k, v] of Object.entries(e.custosKit)) naoNeg(`Custo "${k}"`, v?.valor);
    for (const c of e.cotacoesKit ?? []) if (c.valor !== null) naoNeg(`Cotação do kit (${c.fornecedor})`, c.valor);
    e.itensAdicionais.forEach((it, i) => {
      const n = it.descricao?.trim() || `Item adicional ${i + 1}`;
      naoNeg(`${n}: quantidade`, it.quantidade);
      naoNeg(`${n}: custo unitário`, it.custoUnitario);
    });

    // Comercial
    const c = e.comercial;
    fracao("Margem desejada", c.margemDesejada, 1, true);
    fracao("Margem mínima", c.margemMinima, 1, true);
    fracao("Contingência", c.contingencia, 1, true);
    fracao("Parcela de serviços", c.parcelaServicos);
    naoNeg("Comissões fixas (R$)", c.comissoesFixas);
    c.percentuais.forEach((p) => fracao(p.nome || "Percentual", p.aliquota, 1, true));
    if (c.precoNegociado != null) checar("Preço negociado", c.precoNegociado, { min: 0, minExclusivo: true });

    // Premissas financeiras
    const p = e.premissas;
    checar("Horizonte de análise (anos)", p.horizonteAnos, { min: 1, max: 50, inteiro: true }, String);
    checar("Reajuste tarifário anual", p.reajusteTarifario, { min: -0.5, max: 1 }, PCT);
    checar("Inflação anual", p.inflacao, { min: -0.5, max: 1 }, PCT);
    checar("TMA", p.tma, { min: 0, max: 1 }, PCT);
    fracao("Degradação anual", p.degradacaoAnual, 0.1);
    fracao("Degradação do 1º ano", p.degradacaoAno1, 0.1);
    fracao("O&M anual (% do investimento)", p.opexAnualPct, 0.2);
    fracao("Valor residual", p.valorResidualPct);
    fracao("Fio B após 2028", p.fioBPos2028);
    naoNeg("Fator de emissão (tCO2/MWh)", p.fatorEmissaoTco2Mwh);
    checar("Ano de substituição do inversor", p.substituicaoInversorAno, { min: 0, max: 50, inteiro: true }, String);
    fracao("Custo de substituição do inversor (% do investimento)", p.substituicaoInversorPctCapex);
  } catch {
    erros.push("Dados da proposta incompletos ou em formato inválido.");
  }
  return erros;
}
