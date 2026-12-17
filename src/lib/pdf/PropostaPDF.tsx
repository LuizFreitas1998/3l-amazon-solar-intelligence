import React from "react";
import { Document, Page, Text, View, StyleSheet, Svg, Rect, Polygon, Path, Defs, ClipPath, G } from "@react-pdf/renderer";
import type { EstadoProposta } from "@/lib/proposta";
import type { OnGridResult } from "@/lib/engine/ongrid";
import type { OffGridResult } from "@/lib/engine/offgrid";
import type { PrecificacaoResult, ItemCusto } from "@/lib/engine/pricing";
import { CATEGORIAS, ROTULO_BASE } from "@/lib/engine/pricing";
import type { ViabilidadeResult } from "@/lib/engine/viability";
import { MESES } from "@/lib/engine/ongrid";
import { moeda, num, int, pct, anos, data } from "@/lib/format";

const VERDE = "#13291F";
const LARANJA = "#E0662B";
const CINZA = "#5b6b63";

const s = StyleSheet.create({
  pagina: { padding: 40, paddingBottom: 56, fontSize: 9.5, fontFamily: "Helvetica", color: "#1d2b25" },
  capa: { padding: 0, backgroundColor: VERDE, color: "white" },
  h1: { fontSize: 15, fontFamily: "Helvetica-Bold", color: VERDE, marginBottom: 8, marginTop: 4 },
  h2: { fontSize: 11, fontFamily: "Helvetica-Bold", color: VERDE, marginTop: 10, marginBottom: 4 },
  p: { lineHeight: 1.3, marginBottom: 4 },
  suave: { color: CINZA },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#dfe4e0", paddingVertical: 3 },
  th: { fontFamily: "Helvetica-Bold", color: CINZA, fontSize: 8 },
  kpis: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 6 },
  kpi: { width: "23.5%", borderWidth: 0.6, borderColor: "#dfe4e0", borderRadius: 6, padding: 7 },
  kpiRot: { fontSize: 7.5, color: CINZA },
  kpiVal: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 2 },
  rodape: { position: "absolute", bottom: 22, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: CINZA },
  faixa: { backgroundColor: LARANJA, height: 3, marginBottom: 12 },
  aviso: { backgroundColor: "#fbe7dc", padding: 6, borderRadius: 4, marginVertical: 4, fontSize: 8.5 },
});

function Logo({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 100 115">
      <Defs><ClipPath id="c"><Rect x={0} y={0} width={100} height={115} rx={20} ry={20} /></ClipPath></Defs>
      <G clipPath="url(#c)">
        <Rect x={0} y={0} width={100} height={115} fill={VERDE} />
        <Polygon points="61,0 100,0 100,50 39,115 0,115 0,64" fill="#F4F4F2" />
        <Path d="M61 0 H100 V50 H64 Q61 50 61 47 Z" fill={LARANJA} />
        <Path d="M0 65 H36 Q39 65 39 68 V115 H0 Z" fill={LARANJA} />
      </G>
    </Svg>
  );
}

function Tabela({ colunas, linhas, larguras }: { colunas: string[]; linhas: (string | number)[][]; larguras: number[] }) {
  return (
    <View style={{ marginVertical: 4 }}>
      <View style={s.linha} fixed>
        {colunas.map((c, i) => <Text key={i} style={[s.th, { width: `${larguras[i]}%`, textAlign: i === 0 ? "left" : "right" }]}>{c}</Text>)}
      </View>
      {linhas.map((l, j) => (
        <View key={j} style={s.linha} wrap={false}>
          {l.map((c, i) => <Text key={i} style={{ width: `${larguras[i]}%`, textAlign: i === 0 ? "left" : "right" }}>{String(c)}</Text>)}
        </View>
      ))}
    </View>
  );
}

function Kpis({ itens }: { itens: [string, string][] }) {
  return (
    <View style={s.kpis}>
      {itens.map(([r, v]) => (
        <View key={r} style={s.kpi}><Text style={s.kpiRot}>{r}</Text><Text style={s.kpiVal}>{v}</Text></View>
      ))}
    </View>
  );
}

function Barras({ series, cores, altura = 110 }: { series: number[][]; cores: string[]; altura?: number }) {
  const max = Math.max(1, ...series.flat());
  return (
    <View style={{ marginVertical: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: altura, gap: 4, borderBottomWidth: 0.6, borderBottomColor: "#c9d1cc" }}>
        {MESES.map((m, i) => (
          <View key={m} style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 1 }}>
            {series.map((ser, k) => <View key={k} style={{ flex: 1, height: (ser[i] / max) * altura, backgroundColor: cores[k] }} />)}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 4, marginTop: 2 }}>
        {MESES.map((m) => <Text key={m} style={{ flex: 1, textAlign: "center", fontSize: 7, color: CINZA }}>{m}</Text>)}
      </View>
    </View>
  );
}

function Legenda({ itens }: { itens: [string, string][] }) {
  return (
    <View style={{ flexDirection: "row", gap: 12, marginBottom: 4 }}>
      {itens.map(([n, c]) => (
        <View key={n} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><View style={{ width: 8, height: 8, backgroundColor: c }} /><Text style={{ fontSize: 8 }}>{n}</Text></View>
      ))}
    </View>
  );
}

export interface DadosPDF {
  versao: "comercial" | "gerencial";
  codigo: string;
  revisao: number;
  emitidaEm: Date;
  validadeDias: number;
  condicoesPagamento: string;
  ficticio: boolean;
  cliente: { nome: string; documento: string | null; endereco: string | null; cidade: string | null; uf: string | null; email: string | null; telefone: string | null; segmento: string };
  uc?: { numero: string; concessionaria: string | null } | null;
  vendedor: string | null;
  estado: EstadoProposta;
  onGrid?: OnGridResult;
  offGrid?: OffGridResult;
  kwp: number;
  geracaoMensal: number[];
  geracaoAnual: number;
  itens: ItemCusto[];
  precificacao: PrecificacaoResult | null;
  viabilidade: ViabilidadeResult | null;
  comissoes: { nome: string; regra: string; valor: number; status: string }[];
  textoInstitucional: string;
  garantiaInstalacaoAnos: number;
}

export function PropostaPDF(d: DadosPDF) {
  const ger = d.versao === "gerencial";
  const e = d.estado;
  const v = d.viabilidade;
  const pr = d.precificacao;
  const validoAte = new Date(d.emitidaEm.getTime() + d.validadeDias * 86400000);
  const rodape = (
    <View style={s.rodape} fixed>
      <Text style={{ maxWidth: "88%" }}>3L Amazon Solar Intelligence · Proposta {d.codigo} rev. {d.revisao}{ger ? " · USO INTERNO" : ""}{d.ficticio ? " · DADOS FICTÍCIOS" : ""}</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
  const kitSemPreco = d.itens.filter((i) => ["kit", "materiais_dc", "materiais_ac"].includes(i.categoria));
  const garantias: string[] = [];
  if (e.equipamentos.modulo.descricao) garantias.push(`Módulos ${e.equipamentos.modulo.descricao}: ${e.equipamentos.modulo.garantiaAnos ?? "conforme fabricante"}${e.equipamentos.modulo.garantiaAnos ? " anos contra defeitos de fabricação" : ""}; garantia de desempenho conforme datasheet do fabricante.`);
  if (e.equipamentos.inversor.descricao) garantias.push(`Inversor ${e.equipamentos.inversor.descricao}: ${e.equipamentos.inversor.garantiaAnos ?? "conforme fabricante"}${e.equipamentos.inversor.garantiaAnos ? " anos" : ""}.`);
  if (e.equipamentos.bateria?.descricao) garantias.push(`Baterias ${e.equipamentos.bateria.descricao}: ${e.equipamentos.bateria.garantiaAnos ?? "conforme fabricante"}${e.equipamentos.bateria.garantiaAnos ? " anos" : ""}.`);
  garantias.push(`Serviços de instalação 3L Amazon: ${d.garantiaInstalacaoAnos} ano(s).`);

  return (
    <Document title={`Proposta ${d.codigo}`} author="3L Amazon" language="pt-BR">
      {/* 1. Capa */}
      <Page size="A4" style={s.capa}>
        <View style={{ padding: 50, flex: 1, justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Logo size={46} />
            <View><Text style={{ fontSize: 16, fontFamily: "Helvetica-Bold" }}>3L Amazon</Text><Text style={{ fontSize: 9, color: "#ec8452", letterSpacing: 2 }}>SOLAR INTELLIGENCE</Text></View>
          </View>
          <View>
            <Text style={{ fontSize: 11, color: "#ec8452", marginBottom: 8 }}>{ger ? "PROPOSTA – VERSÃO GERENCIAL (USO INTERNO)" : "PROPOSTA COMERCIAL"}</Text>
            <Text style={{ fontSize: 30, fontFamily: "Helvetica-Bold", lineHeight: 1.15 }}>Sistema de energia solar {e.tipo === "on_grid" ? "conectado à rede" : "isolado (Off Grid)"}</Text>
            <Text style={{ fontSize: 22, marginTop: 6 }}>{num(d.kwp, 2)} kWp</Text>
            <Text style={{ fontSize: 13, marginTop: 24 }}>{d.cliente.nome}</Text>
            <Text style={{ fontSize: 10, opacity: 0.7, marginTop: 4 }}>Proposta {d.codigo} · revisão {d.revisao} · emitida em {data(d.emitidaEm)}</Text>
            {d.ficticio && <Text style={{ fontSize: 10, color: "#ec8452", marginTop: 10 }}>DADOS FICTÍCIOS – DOCUMENTO DE DEMONSTRAÇÃO</Text>}
          </View>
          <View style={{ height: 4, backgroundColor: LARANJA, width: 120 }} />
        </View>
      </Page>

      <Page size="A4" style={s.pagina}>
        <View style={s.faixa} />
        {/* 2. Apresentação institucional */}
        <Text style={s.h1}>Apresentação</Text>
        <Text style={s.p}>{d.textoInstitucional}</Text>
        {/* 3. Dados do cliente */}
        <Text style={s.h2}>Dados do cliente</Text>
        <Tabela colunas={["Campo", "Informação"]} larguras={[30, 70]} linhas={[
          ["Cliente", d.cliente.nome], ["CPF/CNPJ", d.cliente.documento ?? "—"],
          ["Endereço", [d.cliente.endereco, d.cliente.cidade && `${d.cliente.cidade}/${d.cliente.uf ?? ""}`].filter(Boolean).join(" – ") || "—"],
          ["Contato", [d.cliente.telefone, d.cliente.email].filter(Boolean).join(" · ") || "—"],
          ["Unidade consumidora", d.uc ? `${d.uc.numero}${d.uc.concessionaria ? ` · ${d.uc.concessionaria}` : ""}` : "—"],
          ["Consultor", d.vendedor ?? "—"],
        ]} />
        {/* 4–5. Diagnóstico e histórico */}
        {e.tipo === "on_grid" && d.onGrid && (
          <>
            <Text style={s.h2}>Diagnóstico do consumo</Text>
            <Kpis itens={[
              ["Consumo médio", `${int(d.onGrid.consumoMedioMensal)} kWh/mês`],
              ["Consumo anual", `${int(d.onGrid.consumoAnual)} kWh`],
              ["Tarifa com tributos", `${moeda(e.onGrid.tarifaKwh)}/kWh`],
              ["Conta média atual", moeda(d.onGrid.balanco.totais.contaSemSolar / 12)],
            ]} />
            <Text style={s.h2}>Histórico de consumo × geração estimada</Text>
            <Legenda itens={[["Consumo (kWh)", VERDE], ["Geração estimada (kWh)", LARANJA]]} />
            <Barras series={[e.consumoMensal, d.geracaoMensal]} cores={[VERDE, LARANJA]} />
          </>
        )}
        {e.tipo === "off_grid" && d.offGrid && (
          <>
            <Text style={s.h2}>Perfil de cargas</Text>
            <Tabela colunas={["Equipamento", "Qtd.", "Potência (W)", "h/dia", "kWh/dia"]} larguras={[40, 12, 16, 12, 20]}
              linhas={e.offGrid.cargas.map((c) => [c.nome + (c.essencial ? " (essencial)" : ""), c.quantidade, int(c.potenciaW), num(c.horasDia, 1), num((c.quantidade * c.potenciaW * c.horasDia) / 1000, 2)])} />
          </>
        )}
        {rodape}
      </Page>

      <Page size="A4" style={s.pagina}>
        <View style={s.faixa} />
        {/* 6–9. Solução, dimensionamento, equipamentos, geração */}
        <Text style={s.h1}>Solução recomendada</Text>
        <Text style={s.p}>
          {e.tipo === "on_grid"
            ? `Sistema fotovoltaico conectado à rede de ${num(d.kwp, 2)} kWp, dimensionado para atender ${pct(e.onGrid.percentualCompensacao, 0)} do consumo compensável, com compensação de energia conforme a Lei 14.300/2022 (${e.onGrid.enquadramento === "GD2" ? "GD II" : "GD I"}).`
            : `Sistema isolado de ${num(d.kwp, 2)} kWp com banco de baterias ${d.offGrid ? `de ${num(d.offGrid.baterias.capacidadeTotalKwh, 1)} kWh` : ""} e ${e.offGrid.diasAutonomia} dia(s) de autonomia.`}
        </Text>
        <Text style={s.h2}>Dimensionamento</Text>
        {d.onGrid && (
          <Kpis itens={[
            ["Potência instalada", `${num(d.onGrid.kwpInstalado, 2)} kWp`], ["Módulos", `${d.onGrid.numeroModulos} un`],
            ["Inversores", `${d.onGrid.numeroInversores} × ${num(e.equipamentos.inversor.potenciaKw, 1)} kW`], ["Área estimada", `${num(d.onGrid.areaNecessaria, 0)} m²`],
            ["Geração anual", `${int(d.onGrid.geracaoAnual)} kWh`], ["Geração média", `${int(d.onGrid.geracaoAnual / 12)} kWh/mês`],
            ["Produtividade", `${int(d.onGrid.produtividade)} kWh/kWp`], ["Performance Ratio", pct(d.onGrid.pr)],
          ]} />
        )}
        {d.offGrid && (
          <Kpis itens={[
            ["Potência FV", `${num(d.offGrid.kwpInstalado, 2)} kWp`], ["Módulos", `${d.offGrid.numeroModulos} un`],
            ["Baterias", `${d.offGrid.baterias.total} un · ${num(d.offGrid.baterias.capacidadeTotalKwh, 1)} kWh`], ["Inversor", `${num(d.offGrid.potenciaInversorKw, 1)} kW`],
            ["Consumo diário", `${num(d.offGrid.consumoDiarioKwh, 2)} kWh`], ["Autonomia", `${e.offGrid.diasAutonomia} dia(s)`],
            ["Capacidade útil", `${num(d.offGrid.capacidadeUtilKwh, 1)} kWh`], ["Gerador auxiliar", d.offGrid.necessitaGerador ? "Recomendado" : "Não necessário"],
          ]} />
        )}
        <Text style={[s.p, s.suave]}>Irradiação: {e.irradiacao.fonte || "—"}{e.irradiacao.referencia ? ` (${e.irradiacao.referencia})` : ""}. Estimativas de geração dependem das condições climáticas e de instalação.</Text>
        <Text style={s.h2}>Especificações dos equipamentos</Text>
        <Tabela colunas={["Equipamento", "Especificação"]} larguras={[30, 70]} linhas={[
          ["Módulo fotovoltaico", `${e.equipamentos.modulo.descricao} · ${int(e.equipamentos.modulo.potenciaWp)} Wp`],
          ["Inversor", `${e.equipamentos.inversor.descricao} · ${num(e.equipamentos.inversor.potenciaKw, 1)} kW`],
          ...(e.equipamentos.bateria?.descricao ? [["Bateria", `${e.equipamentos.bateria.descricao} · ${num(e.equipamentos.bateria.capacidadeKwh, 2)} kWh · ${int(e.equipamentos.bateria.tensaoV)} V`]] : []),
        ]} />
        <Text style={s.h2}>Geração mensal estimada (kWh)</Text>
        <Tabela colunas={["", ...MESES]} larguras={[10, ...Array(12).fill(7.5)]} linhas={[["kWh", ...d.geracaoMensal.map((g) => int(g))]]} />
        {/* 10–11. Escopo */}
        <Text style={s.h2}>Escopo de fornecimento</Text>
        <Tabela colunas={["Item", "Quantidade"]} larguras={[75, 25]} linhas={kitSemPreco.map((i) => [i.descricao, `${num(i.quantidade, i.quantidade % 1 ? 2 : 0)} ${i.unidade}`])} />
        <Text style={s.h2}>Escopo de instalação</Text>
        <Text style={s.p}>Projeto elétrico, ART e homologação junto à concessionária{e.tipo === "off_grid" ? " (quando aplicável)" : ""}; instalação mecânica e elétrica; comissionamento e testes; configuração do monitoramento; entrega técnica e orientação de uso.</Text>
        {rodape}
      </Page>

      <Page size="A4" style={s.pagina}>
        <View style={s.faixa} />
        {/* 12–19. Investimento e retorno */}
        <Text style={s.h1}>Investimento e retorno</Text>
        <Kpis itens={[
          ["Investimento total", moeda(pr?.precoFinal)], ["Preço por Wp", pr?.precoPorKwp ? moeda(pr.precoPorKwp / 1000) : "—"],
          ["Economia mensal (ano 1)", v ? moeda(v.economiaMensalAno1) : "—"], ["Economia anual (ano 1)", v ? moeda(v.economiaAno1) : "—"],
          ["Payback simples", v ? anos(v.paybackSimples) : "—"], ["TIR", v?.tir != null ? pct(v.tir) : "—"],
          ["VPL", v ? moeda(v.vpl) : "—"], ["ROI", v ? pct(v.roi) : "—"],
        ]} />
        <Text style={s.h2}>Condições de pagamento</Text>
        <Text style={s.p}>{d.condicoesPagamento || "A combinar."}</Text>
        {v && (
          <>
            {v.mensagens.map((m) => <Text key={m} style={s.aviso}>{m}</Text>)}
            <Text style={s.h2}>Fluxo de caixa projetado ({v.fluxos.length} anos)</Text>
            <Tabela
              colunas={["Ano", "Geração (kWh)", "Economia", "O&M e trocas", "Fluxo", "Acumulado"]}
              larguras={[10, 18, 18, 18, 18, 18]}
              linhas={[["0", "—", "—", "—", moeda(-(pr?.precoFinal ?? 0)), moeda(-(pr?.precoFinal ?? 0))], ...v.fluxos.map((l) => [String(l.ano), int(l.geracao), moeda(l.economia), moeda(l.opex + l.substituicoes), moeda(l.fluxo), moeda(l.acumulado)])]}
            />
            <Text style={[s.p, s.suave]}>
              Premissas: reajuste tarifário {pct(e.premissas.reajusteTarifario)} a.a.; TMA {pct(e.premissas.tma)} a.a.; degradação {pct(e.premissas.degradacaoAno1)} no ano 1 e {pct(e.premissas.degradacaoAnual, 2)} a.a.; O&M {pct(e.premissas.opexAnualPct)} do investimento a.a. corrigido por {pct(e.premissas.inflacao)} a.a.{e.tipo === "on_grid" ? `; TUSD Fio B sobre energia compensada conforme Lei 14.300/2022, com ${pct(e.premissas.fioBPos2028, 0)} a partir de 2029 (premissa)` : `; custo evitado ${moeda(e.offGrid.custoEvitadoKwh)}/kWh`}. Valores estimados, sem garantia de resultado financeiro.
            </Text>
            {/* 20. Benefícios ambientais */}
            <Text style={s.h2}>Benefícios ambientais</Text>
            <Text style={s.p}>Energia renovável estimada em {int(v.geracaoTotal / 1000)} MWh em {v.fluxos.length} anos, evitando cerca de {num(v.co2EvitadoT, 1)} t de CO2 equivalente (fator de emissão de {num(e.premissas.fatorEmissaoTco2Mwh, 4)} tCO2/MWh do Sistema Interligado Nacional; premissa informada na memória de cálculo).</Text>
          </>
        )}
        {rodape}
      </Page>

      {ger && pr && (
        <Page size="A4" style={s.pagina}>
          <View style={[s.faixa, { backgroundColor: "#b42318" }]} />
          <Text style={s.h1}>Versão gerencial – composição de custos e resultado</Text>
          <Text style={s.aviso}>Documento interno da 3L Amazon. Contém custos, tributos, comissões e margens. Não enviar ao cliente.</Text>
          <Text style={s.h2}>Composição de custos</Text>
          <Tabela colunas={["Categoria", "Descrição", "Qtd.", "Unitário", "Total"]} larguras={[20, 38, 10, 16, 16]}
            linhas={d.itens.map((i) => [CATEGORIAS[i.categoria].nome, i.descricao, num(i.quantidade, 2), moeda(i.custoUnitario), moeda(i.quantidade * i.custoUnitario)])} />
          <Kpis itens={[["Custo direto (c/ contingência)", moeda(pr.custoDireto)], ["Custo indireto", moeda(pr.custoIndireto)], ["Custo total", moeda(pr.custoTotal)], ["Custo por kWp", moeda(pr.custoPorKwp)]]} />
          <Text style={s.h2}>Tributos, comissões e taxas</Text>
          <Tabela colunas={["Item", "Base", "Alíquota"]} larguras={[50, 25, 25]} linhas={e.comercial.percentuais.map((p) => [p.nome, ROTULO_BASE[p.base] ?? p.base, pct(p.aliquota, 2)])} />
          <Text style={s.h2}>Demonstração de resultado</Text>
          <Tabela colunas={["Linha", "Valor", "% da receita"]} larguras={[50, 25, 25]} linhas={[
            ["Receita bruta", moeda(pr.dre.receitaBruta), "100,0 %"], ["(-) Tributos sobre receita", moeda(-pr.dre.deducoes), pct(pr.dre.deducoes / pr.dre.receitaBruta)],
            ["(-) Custo direto", moeda(-pr.dre.custoDireto), pct(pr.dre.custoDireto / pr.dre.receitaBruta)], ["(-) Comissões", moeda(-pr.dre.comissoes), pct(pr.dre.comissoes / pr.dre.receitaBruta)],
            ["(-) Taxas e custos financeiros", moeda(-pr.dre.outrosVariaveis), pct(pr.dre.outrosVariaveis / pr.dre.receitaBruta)],
            ["= Margem de contribuição", moeda(pr.dre.margemContribuicao), pct(pr.dre.margemContribuicaoPct)], ["(-) Custos indiretos", moeda(-pr.dre.custoIndireto), pct(pr.dre.custoIndireto / pr.dre.receitaBruta)],
            ["(-) Tributos sobre o lucro", moeda(-pr.dre.tributosLucro), pct(pr.dre.tributosLucro / pr.dre.receitaBruta)], ["= Lucro líquido", moeda(pr.dre.lucroLiquido), pct(pr.dre.margemLiquida)],
          ]} />
          <Kpis itens={[["Preço mínimo", moeda(pr.precoMinimo)], ["Preço recomendado", moeda(pr.precoRecomendado)], ["Preço negociado", moeda(pr.precoFinal)], ["Markup", num(pr.dre.markup, 3)]]} />
          {pr.alertas.map((a) => <Text key={a} style={s.aviso}>{a}</Text>)}
          {d.comissoes.length > 0 && (
            <>
              <Text style={s.h2}>Comissões</Text>
              <Tabela colunas={["Beneficiário", "Regra", "Valor", "Status"]} larguras={[30, 30, 20, 20]} linhas={d.comissoes.map((c) => [c.nome, c.regra, moeda(c.valor), c.status])} />
            </>
          )}
          {rodape}
        </Page>
      )}

      <Page size="A4" style={s.pagina}>
        <View style={s.faixa} />
        {/* 21–25 */}
        <Text style={s.h1}>Garantias, cronograma e condições</Text>
        <Text style={s.h2}>Garantias</Text>
        {garantias.map((g) => <Text key={g} style={s.p}>• {g}</Text>)}
        <Text style={s.h2}>Cronograma estimado</Text>
        <Tabela colunas={["Etapa", "Prazo estimado"]} larguras={[70, 30]} linhas={[
          ["Assinatura do contrato e sinal", "Dia 0"], ["Visita técnica e projeto executivo", "até 10 dias"],
          ...(e.tipo === "on_grid" ? [["Solicitação de acesso à concessionária", "conforme prazos regulatórios"]] : []),
          ["Entrega dos equipamentos", "conforme disponibilidade do fornecedor"], ["Instalação e comissionamento", "3 a 10 dias úteis, conforme porte"],
          ...(e.tipo === "on_grid" ? [["Vistoria e troca do medidor pela concessionária", "conforme prazos regulatórios"]] : []),
          ["Entrega técnica e treinamento", "na conclusão"],
        ]} />
        <Text style={s.h2}>Responsabilidades</Text>
        <Text style={s.p}>3L Amazon: projeto, fornecimento dos itens do escopo, instalação, comissionamento, documentação técnica e acompanhamento da homologação. Cliente: acesso ao local, disponibilização de documentos, adequações civis e elétricas fora do escopo e pagamento das taxas da concessionária, quando houver.</Text>
        <Text style={s.h2}>Validade</Text>
        <Text style={s.p}>Esta proposta é válida até {data(validoAte)} ({d.validadeDias} dias). Preços sujeitos à confirmação de disponibilidade dos equipamentos.</Text>
        {!ger && (
          <>
            <Text style={s.h2}>Aceite</Text>
            <Text style={[s.p, s.suave]}>Aceite eletrônico: integração com plataforma de assinatura eletrônica prevista em fase futura (depende de contrato e credenciais). Até lá, o aceite pode ser feito pela assinatura abaixo.</Text>
            <View style={{ flexDirection: "row", gap: 30, marginTop: 40 }}>
              <View style={{ flex: 1, borderTopWidth: 0.8, borderTopColor: "#333", paddingTop: 4 }}><Text>{d.cliente.nome}</Text><Text style={s.suave}>Cliente · data: ___/___/______</Text></View>
              <View style={{ flex: 1, borderTopWidth: 0.8, borderTopColor: "#333", paddingTop: 4 }}><Text>3L Amazon</Text><Text style={s.suave}>{d.vendedor ?? "Consultor"}</Text></View>
            </View>
          </>
        )}
        {rodape}
      </Page>
    </Document>
  );
}
