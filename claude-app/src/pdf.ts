import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { nomeTelhado, type ResultadoProposta } from "@/lib/proposta";
import { CATEGORIAS } from "@/lib/engine/pricing";
import type { Estado, Proposta } from "./store";
import { comissaoPrevista, STATUS } from "./negocio";
import { moeda, num, int, pct, anos, dataBR } from "./ui";

const VERDE: [number, number, number] = [19, 41, 31];
const LARANJA: [number, number, number] = [224, 102, 43];
const CINZA: [number, number, number] = [95, 105, 100];

/** Helvetica padrão do PDF não tem alguns símbolos: troca por equivalentes. */
const t = (s: string) =>
  s
    .replace(/[−–]/g, "-")
    .replace(/₂/g, "2")
    .replace(/→/g, "->")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=");

export async function gerarPdf(tipo: "comercial" | "gerencial", p: Proposta, r: ResultadoProposta, st: Estado): Promise<Blob> {
  if (r.erros.length) throw new Error("Resolva as pendências antes de gerar o documento.");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 16;
  const e = p.estado;
  const cli = st.clientes[p.clienteId];
  const emp = st.empresa;
  const nomeEmp = emp?.nome || "3L Amazon Solar";
  let y = 0;

  // Cabeçalho
  doc.setFillColor(...VERDE);
  doc.rect(0, 0, W, 38, "F");
  doc.setFillColor(...LARANJA);
  doc.roundedRect(M, 9, 20, 20, 4, 4, "F");
  doc.setFillColor(255, 255, 255);
  doc.triangle(M + 11.5, 12, M + 6, 20.5, M + 10.5, 20.5, "F");
  doc.triangle(M + 9.5, 26, M + 14, 18, M + 9.5, 18, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(t(nomeEmp), M + 26, 17);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const contato = [emp?.cnpj && `CNPJ ${emp.cnpj}`, emp?.telefone, emp?.email, emp?.cidade].filter(Boolean).join("  ·  ");
  if (contato) doc.text(t(contato), M + 26, 23);
  doc.setFontSize(11);
  doc.text(t(tipo === "comercial" ? "Proposta comercial" : "Relatório gerencial (uso interno)"), M + 26, 30);
  doc.setFontSize(9);
  doc.text(t(`${p.codigo}  ·  ${dataBR(new Date().toISOString())}`), W - M, 30, { align: "right" });
  y = 48;

  if (p.ficticio || e.irradiacao.ficticio) {
    doc.setFillColor(253, 236, 224);
    doc.rect(M, y - 5, W - 2 * M, 9, "F");
    doc.setTextColor(...LARANJA);
    doc.setFontSize(9);
    doc.text(t("DOCUMENTO DE DEMONSTRAÇÃO: contém dados fictícios. Não use para fins comerciais."), M + 3, y + 0.5);
    y += 14;
  }

  const titulo = (s: string) => {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(...VERDE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(t(s), M, y);
    doc.setDrawColor(...LARANJA);
    doc.setLineWidth(0.6);
    doc.line(M, y + 2, M + 14, y + 2);
    y += 8;
  };
  const tabela = (head: string[] | null, body: (string | number)[][], opts: { colunasNum?: number[]; larguras?: Record<number, number> } = {}) => {
    autoTable(doc, {
      startY: y,
      head: head ? [head.map(t)] : undefined,
      body: body.map((l) => l.map((c) => t(String(c)))),
      margin: { left: M, right: M },
      theme: "grid",
      styles: { font: "helvetica", fontSize: 9, cellPadding: 1.8, lineColor: [220, 224, 220], textColor: [30, 35, 32] },
      headStyles: { fillColor: VERDE, textColor: 255, fontStyle: "bold" },
      columnStyles: Object.fromEntries([...(opts.colunasNum ?? []).map((i) => [i, { halign: "right" as const }]), ...Object.entries(opts.larguras ?? {}).map(([k, w]) => [k, { cellWidth: w }])]),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = (doc as any).lastAutoTable.finalY + 8;
  };
  const destaques = (itens: [string, string][]) => {
    const n = itens.length;
    const gap = 3;
    const w = (W - 2 * M - gap * (n - 1)) / n;
    itens.forEach(([rot, val], i) => {
      const x = M + i * (w + gap);
      doc.setFillColor(i === 0 ? LARANJA[0] : 240, i === 0 ? LARANJA[1] : 243, i === 0 ? LARANJA[2] : 239);
      doc.roundedRect(x, y, w, 20, 2, 2, "F");
      doc.setTextColor(...(i === 0 ? ([255, 255, 255] as [number, number, number]) : CINZA));
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(t(rot), x + 3, y + 6);
      doc.setTextColor(...(i === 0 ? ([255, 255, 255] as [number, number, number]) : VERDE));
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(t(val), x + 3, y + 15, { maxWidth: w - 5 });
    });
    y += 27;
  };

  // Cliente
  titulo("Cliente");
  tabela(null, [
    ["Nome", cli?.nome ?? "—"],
    ["Documento", cli?.documento || "—"],
    ["Local", [cli?.cidade, cli?.uf].filter(Boolean).join(" / ") || "—"],
    ["Contato", [cli?.telefone, cli?.email].filter(Boolean).join("  ·  ") || "—"],
  ], { larguras: { 0: 40 } });

  // Sistema
  const mod = e.equipamentos.modulo;
  const inv = e.equipamentos.inversor;
  titulo(
    e.tipo === "on_grid" ? "Sistema fotovoltaico conectado à rede (On Grid)" : e.tipo === "hibrido" ? "Sistema fotovoltaico híbrido (rede + baterias de backup)" : "Sistema fotovoltaico isolado (Off Grid)",
  );
  const og = r.onGrid;
  const off = r.offGrid;
  const linhasSist: string[][] = [
    ...(p.local ? [["Local de instalação", `${p.local.nome}/${p.local.uf}`]] : []),
    ...(e.telhado ? [["Tipo de telhado", nomeTelhado(e.telhado)]] : []),
    ["Potência instalada", `${num(r.kwp)} kWp`],
    ["Módulos", `${og?.numeroModulos ?? off?.numeroModulos} × ${mod.descricao} (${int(mod.potenciaWp)} Wp)`],
    ["Inversores", `${og?.numeroInversores ?? off?.inversores} × ${inv.descricao} (${num(inv.potenciaKw, 1)} kW)`],
    ["Geração estimada", `${int(r.geracaoAnual)} kWh/ano  ·  média ${int(r.geracaoAnual / 12)} kWh/mês`],
  ];
  if (r.hibrido && e.equipamentos.bateria) {
    linhasSist.push(["Baterias (backup)", `${r.hibrido.baterias.total} × ${e.equipamentos.bateria.descricao}  ·  ${num(r.hibrido.baterias.capacidadeTotalKwh, 1)} kWh`]);
    linhasSist.push(["Autonomia na falta de rede", `${num(r.hibrido.autonomiaRealH, 1)} h para ${int(r.hibrido.potenciaBackupW)} W de cargas essenciais`]);
  }
  if (og && og.areaNecessaria > 0) linhasSist.push(["Área de telhado estimada", `${num(og.areaNecessaria, 1)} m²`]);
  if (off && e.equipamentos.bateria) {
    linhasSist.push(["Baterias", `${off.baterias.total} × ${e.equipamentos.bateria.descricao}  ·  ${num(off.baterias.capacidadeTotalKwh, 1)} kWh`]);
    linhasSist.push(["Consumo atendido", `${num(off.consumoDiarioKwh)} kWh/dia  ·  autonomia ${num(e.offGrid.diasAutonomia, 1)} dia(s)`]);
  }
  const garantias = [mod.garantiaAnos && `módulos ${mod.garantiaAnos} anos`, inv.garantiaAnos && `inversor ${inv.garantiaAnos} anos`].filter(Boolean).join("  ·  ");
  if (garantias) linhasSist.push(["Garantias de fabricante", garantias]);
  tabela(null, linhasSist, { larguras: { 0: 48 } });

  // Itens do kit (composição sem preços do kit escolhido na aba Custos; sem kit com itens, a seção não aparece)
  const kitEsc = e.cotacoesKit?.find((c) => c.escolhida);
  const itensKit = (kitEsc?.itens ?? []).filter((i) => i.descricao.trim());
  if (itensKit.length) {
    titulo("Itens do kit");
    tabela(["Qtd.", "Un.", "Item"], itensKit.map((i) => [int(i.quantidade), i.unidade || "un", i.descricao]), { colunasNum: [0], larguras: { 0: 16, 1: 14 } });
  }

  // Gráfico mensal
  if (y > 215) {
    doc.addPage();
    y = 20;
  }
  const meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const ger = r.geracaoMensal;
  const cons = e.tipo !== "off_grid" ? e.consumoMensal : null;
  const maxV = Math.max(1, ...ger, ...(cons ?? []));
  const gh = 38;
  const gw = W - 2 * M;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...CINZA);
  doc.text(t(cons ? "Consumo x geração estimada (kWh/mês)" : "Geração estimada (kWh/mês)"), M, y);
  y += 3;
  const passo = gw / 12;
  meses.forEach((m, i) => {
    const x0 = M + i * passo + 2;
    const bw = cons ? (passo - 4) / 2 : passo - 4;
    if (cons) {
      const h = (cons[i] / maxV) * gh;
      doc.setFillColor(190, 198, 192);
      doc.rect(x0, y + gh - h, bw, h, "F");
    }
    const h2 = (ger[i] / maxV) * gh;
    doc.setFillColor(...LARANJA);
    doc.rect(x0 + (cons ? bw : 0), y + gh - h2, bw, h2, "F");
    doc.text(m, x0 + (passo - 4) / 2, y + gh + 4, { align: "center" });
  });
  y += gh + 7;
  if (cons) {
    doc.setFillColor(190, 198, 192);
    doc.rect(M, y - 2.5, 3, 3, "F");
    doc.text("Consumo", M + 4.5, y);
    doc.setFillColor(...LARANJA);
    doc.rect(M + 22, y - 2.5, 3, 3, "F");
    doc.text(t("Geração"), M + 26.5, y);
    y += 10;
  }

  // Investimento e retorno
  const pr = r.precificacao!;
  const v = r.viabilidade;
  titulo("Investimento e retorno");
  destaques([
    ["Investimento", moeda(pr.precoFinal)],
    ["Economia no 1º ano", v ? moeda(v.economiaAno1) : "—"],
    ["Retorno (payback)", v ? anos(v.paybackSimples) : "—"],
    ["TIR", v ? pct(v.tir) : "—"],
  ]);
  if (v) {
    tabela(null, [
      ...(pr.precoPorKwp ? [["Valor por kWp instalado", `${moeda(pr.precoPorKwp)}/kWp`] as [string, string]] : []),
      [`Economia acumulada em ${e.premissas.horizonteAnos} anos`, moeda(v.economiaAcumulada)],
      ["Valor presente líquido (VPL)", `${moeda(v.vpl)} (taxa de ${pct(e.premissas.tma)} a.a.)`],
      ["Custo nivelado da energia (LCOE)", `R$ ${num(v.lcoe, 3)}/kWh`],
      ["CO2 evitado", `${num(v.co2EvitadoT, 1)} toneladas`],
    ], { larguras: { 0: 78 } });
  }

  if (tipo === "gerencial") {
    if (e.cotacoesKit?.some((c) => c.valor !== null)) {
      titulo("Cotação do kit por fornecedor");
      const menorV = Math.min(...e.cotacoesKit.filter((c) => c.valor !== null && c.valor > 0).map((c) => c.valor!));
      tabela(
        ["Fornecedor", "Custo do kit", "Origem", "Situação"],
        e.cotacoesKit.map((c) => [c.fornecedor, c.valor === null ? "não informado" : moeda(c.valor), `${c.origem}${c.consultadoEm ? ` (${dataBR(c.consultadoEm)})` : ""}`, [c.escolhida ? "escolhido" : "", c.valor === menorV ? "menor preço" : "", c.valor !== null && !c.precoConfirmado ? "não confirmado" : ""].filter(Boolean).join(", ") || "—"]),
        { colunasNum: [1] },
      );
    }
    titulo("Composição de custos");
    tabela(
      ["Categoria", "Descrição", "Qtd.", "Unid.", "Custo unit.", "Total"],
      r.itens.filter((i) => i.quantidade * i.custoUnitario !== 0).map((i) => [CATEGORIAS[i.categoria].nome, i.descricao, num(i.quantidade, i.quantidade % 1 ? 2 : 0), i.unidade, moeda(i.custoUnitario), moeda(i.quantidade * i.custoUnitario)]),
      { colunasNum: [2, 4, 5] },
    );
    tabela(["Resumo de custos", "Valor"], [...pr.custoPorCategoria.filter((c) => c.valor).map((c) => [c.nome, moeda(c.valor)]), ["Contingência", moeda(pr.contingencia)], ["Custo total", moeda(pr.custoTotal)]], { colunasNum: [1] });
    titulo("Preço e DRE do projeto");
    tabela(null, [
      ["Preço mínimo (margem mínima)", moeda(pr.precoMinimo)],
      ["Preço recomendado (margem desejada)", moeda(pr.precoRecomendado)],
      ["Preço final", `${moeda(pr.precoFinal)}  (desconto sobre o recomendado: ${pct(pr.descontoSobreRecomendado)})`],
    ], { larguras: { 0: 78 } });
    const d = pr.dre;
    tabela(["Linha", "Valor"], [
      ["Receita bruta", moeda(d.receitaBruta)],
      ["(-) Deduções sobre a receita", moeda(-d.deducoes)],
      ["Receita líquida", moeda(d.receitaLiquida)],
      ["(-) Custo direto", moeda(-d.custoDireto)],
      ["(-) Comissões", moeda(-d.comissoes)],
      ["Margem de contribuição", `${moeda(d.margemContribuicao)}  (${pct(d.margemContribuicaoPct)})`],
      ["(-) Custo indireto", moeda(-d.custoIndireto)],
      ["(-) IRPJ/CSLL", moeda(-d.tributosLucro)],
      ["Lucro líquido", `${moeda(d.lucroLiquido)}  (${pct(d.margemLiquida)})`],
      ["Markup", num(d.markup, 3)],
    ], { colunasNum: [1] });
    const com = comissaoPrevista(e, r);
    if (com.length) tabela(["Comissão", "Base", "Percentual", "Valor"], com.map((c) => [c.regra.nome, moeda(c.base), pct(c.percentualAplicado), moeda(c.valor)]), { colunasNum: [1, 2, 3] });
    if (pr.alertas.length) tabela(["Alertas de precificação"], pr.alertas.map((a) => [a]));
    tabela(null, [["Status comercial", STATUS[p.statusComercial]?.nome ?? p.statusComercial], ["Última atualização", dataBR(p.atualizadoEm)]], { larguras: { 0: 48 } });
  }

  if (p.condicoes || p.observacoes) {
    titulo("Condições");
    tabela(null, [
      ...(p.condicoes ? [["Pagamento", p.condicoes]] : []),
      ["Validade", `${p.validadeDias} dias a partir de ${dataBR(new Date().toISOString())}`],
      ...(p.observacoes ? [["Observações", p.observacoes]] : []),
    ], { larguras: { 0: 40 } });
  }

  // Premissas
  if (y > 250) {
    doc.addPage();
    y = 20;
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...CINZA);
  const prem = e.premissas;
  const nota =
    `Estimativas calculadas pelo motor determinístico da plataforma. Irradiação: ${e.irradiacao.fonte || "informada manualmente"}. ` +
    (e.tipo !== "off_grid" ? `Tarifa considerada: R$ ${num(e.onGrid.tarifaKwh, 4)}/kWh com tributos; enquadramento ${e.onGrid.enquadramento}. ` : "") +
    `Reajuste tarifário de ${pct(prem.reajusteTarifario)} a.a., degradação de ${pct(prem.degradacaoAnual)} a.a. e O&M de ${pct(prem.opexAnualPct)} do investimento por ano. ` +
    "A geração real depende do clima, sombreamento e operação; os valores não constituem garantia de geração ou economia.";
  doc.text(doc.splitTextToSize(t(nota), W - 2 * M), M, y);

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...CINZA);
    doc.text(t(`${nomeEmp}  ·  ${p.codigo}  ·  página ${i} de ${paginas}`), W / 2, 290, { align: "center" });
  }
  return doc.output("blob");
}
