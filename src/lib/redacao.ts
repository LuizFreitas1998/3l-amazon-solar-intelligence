import type { EstadoProposta, ResultadoProposta } from "./proposta";

/** Remove custos internos, margens e comissões do estado para perfis sem a permissão "custos". */
export function redigirEstado(e: EstadoProposta): EstadoProposta {
  return {
    ...e,
    equipamentos: {
      modulo: { ...e.equipamentos.modulo, custo: 0 },
      inversor: { ...e.equipamentos.inversor, custo: 0 },
      bateria: e.equipamentos.bateria ? { ...e.equipamentos.bateria, custo: 0 } : undefined,
    },
    parametrosCustos: Object.fromEntries(Object.keys(e.parametrosCustos).map((k) => [k, 0])) as never,
    custosKit: e.custosKit ? (Object.fromEntries(Object.entries(e.custosKit).map(([k, v]) => [k, { ...v, valor: 0 }])) as never) : undefined,
    cotacoesKit: undefined,
    itensAdicionais: [],
    comercial: { ...e.comercial, percentuais: [], margemDesejada: 0, margemMinima: 0, contingencia: 0, comissoesFixas: 0 },
  };
}

export interface ResumoPreco {
  precoRecomendado: number;
  precoFinal: number;
  precoPorKwp: number | null;
  abaixoDoMinimo: boolean;
}

export function resumoPreco(r: ResultadoProposta | null | undefined): ResumoPreco | null {
  const p = r?.precificacao;
  if (!p) return null;
  return { precoRecomendado: p.precoRecomendado, precoFinal: p.precoFinal, precoPorKwp: p.precoPorKwp, abaixoDoMinimo: p.precoFinal < p.precoMinimo - 0.005 };
}

/** Restaura do estado gravado os campos sensíveis que o perfil não pode ver nem alterar. */
export function mesclarSensiveis(novo: EstadoProposta, gravado: EstadoProposta): EstadoProposta {
  const custo = (n: { id?: number; custo: number } | undefined, g: { id?: number; custo: number } | undefined) =>
    n && g && n.id === g.id ? g.custo : (n?.custo ?? 0);
  return {
    ...novo,
    equipamentos: {
      modulo: { ...novo.equipamentos.modulo, custo: custo(novo.equipamentos.modulo, gravado.equipamentos.modulo) },
      inversor: { ...novo.equipamentos.inversor, custo: custo(novo.equipamentos.inversor, gravado.equipamentos.inversor) },
      bateria: novo.equipamentos.bateria ? { ...novo.equipamentos.bateria, custo: custo(novo.equipamentos.bateria, gravado.equipamentos.bateria) } : undefined,
    },
    parametrosCustos: gravado.parametrosCustos,
    custosKit: gravado.custosKit,
    cotacoesKit: gravado.cotacoesKit,
    itensAdicionais: gravado.itensAdicionais,
    comercial: { ...gravado.comercial, precoNegociado: novo.comercial.precoNegociado },
  };
}
