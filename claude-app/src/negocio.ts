import { estadoInicial, calcularProposta, nomeTipoSistema, type EstadoProposta, type ResultadoProposta, type TipoSistema, type TipoTelhado } from "@/lib/proposta";
import { CONFIG_COMERCIAL_PADRAO, PREMISSAS_PADRAO } from "@/lib/domain";
import { parametrosCustosVazios, custosKitVazios, custosKitDefinidos, custosInstalacaoDefinidos } from "@/lib/engine/bom";
import { calcularComissao } from "@/lib/engine/commissions";
import { buscarMunicipio, irradiacaoDe } from "./municipios";
import { lerEstado, novoId, type Proposta, type ResumoProposta, type ConfigComercial } from "./store";

export const STATUS: Record<string, { nome: string; cor: string }> = {
  rascunho: { nome: "Rascunho", cor: "cinza" },
  enviada: { nome: "Enviada", cor: "azul" },
  negociacao: { nome: "Em negociação", cor: "amarelo" },
  aguardando_aprovacao: { nome: "Aguardando aprovação de margem", cor: "laranja" },
  aprovada: { nome: "Venda aprovada", cor: "verde" },
  perdida: { nome: "Perdida", cor: "vermelho" },
};

export const comercialAtual = (): ConfigComercial => lerEstado().comercial ?? structuredClone(CONFIG_COMERCIAL_PADRAO);
export const premissasAtuais = () => lerEstado().premissas ?? { ...PREMISSAS_PADRAO };

export function resumir(r: ResultadoProposta): ResumoProposta {
  return {
    kwp: r.kwp,
    geracaoAnual: r.geracaoAnual,
    preco: r.precificacao?.precoFinal ?? null,
    payback: r.viabilidade?.paybackSimples ?? null,
    tir: r.viabilidade?.tir ?? null,
    economiaAno1: r.viabilidade?.economiaAno1 ?? null,
    margemLiquida: r.precificacao?.dre.margemLiquida ?? null,
    pendencias: r.erros.length,
  };
}

export function proximoCodigo(): string {
  const ano = new Date().getFullYear();
  let n = 0;
  for (const p of Object.values(lerEstado().propostas)) {
    const m = /^3L-(\d{4})-(\d+)/.exec(p.codigo);
    if (m && Number(m[1]) === ano) n = Math.max(n, Number(m[2]));
  }
  return `3L-${ano}-${String(n + 1).padStart(4, "0")}`;
}

export function novaProposta(clienteId: string, tipo: TipoSistema, telhado?: TipoTelhado): Proposta {
  const st = lerEstado();
  const ano = new Date().getFullYear() + 1;
  const e = estadoInicial(tipo, ano, telhado);
  const c = comercialAtual();
  e.comercial = { percentuais: c.percentuais, parcelaServicos: c.parcelaServicos, margemDesejada: c.margemDesejada, margemMinima: c.margemMinima, contingencia: c.contingencia, comissoesFixas: 0, precoNegociado: null };
  e.premissas = { ...premissasAtuais() };
  e.parametrosCustos = st.custos ? { ...parametrosCustosVazios(), ...st.custos.valores } : parametrosCustosVazios();
  e.custosKit = st.custos?.kit ? structuredClone(st.custos.kit) : custosKitVazios();
  const agora = new Date().toISOString();
  const cli = st.clientes[clienteId];
  // Irradiação automática pelo município do cliente, quando ele está cadastrado.
  const mun = buscarMunicipio(cli?.cidade, cli?.uf);
  if (mun) e.irradiacao = irradiacaoDe(mun);
  return {
    local: mun ? { ibge: mun.ibge, nome: mun.nome, uf: mun.uf } : undefined,
    id: novoId(),
    codigo: proximoCodigo(),
    clienteId,
    titulo: `Sistema ${nomeTipoSistema(tipo)}${cli ? ` · ${cli.nome}` : ""}`,
    estado: e,
    resumo: resumir(calcularProposta(e)),
    statusComercial: "rascunho",
    condicoes: "",
    validadeDias: 15,
    observacoes: "",
    criadoEm: agora,
    atualizadoEm: agora,
    versao: 1,
  };
}

export function comissaoPrevista(e: EstadoProposta, r: ResultadoProposta) {
  if (!r.precificacao) return [];
  return comercialAtual().regrasComissao.map((regra) => ({ regra, ...calcularComissao(regra, r.precificacao!.dre, e.comercial.parcelaServicos) }));
}

/** Tarifa com tributos por dentro: (TE + TUSD) / (1 − ICMS − PIS − COFINS). */
export function tarifaComTributos(te: number, tusd: number, icms: number, pis: number, cofins: number) {
  const div = 1 - icms - pis - cofins;
  return div > 0 ? (te + tusd) / div : NaN;
}

/** Custos padrão cadastrados em Configurações (modelo por kit ou o detalhado antigo). */
export function custosConfigurados(): boolean {
  const c = lerEstado().custos;
  return !!c && (custosKitDefinidos(c.kit) || custosInstalacaoDefinidos(c.valores));
}
