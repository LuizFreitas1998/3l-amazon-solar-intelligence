"use server";
import { redirect } from "next/navigation";
import { falharUsuario } from "@/lib/erros";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { calcularProposta, estadoInicial, type EstadoProposta } from "@/lib/proposta";
import { mesclarSensiveis } from "@/lib/redacao";
import { lerConfigComercial, lerPremissas, lerCustosInstalacao } from "@/lib/config";
import { calcularComissao } from "@/lib/engine/commissions";
import type { DadosConta } from "@/lib/domain";
import { derivadosConta } from "@/lib/domain";

/** Somente os dados técnicos: mudar preço ou margem não reabre a aprovação de engenharia. */
function assinaturaTecnica(e: EstadoProposta) {
  return JSON.stringify([e.tipo, e.irradiacao, e.consumoMensal, e.onGrid, e.offGrid, e.equipamentos.modulo.id, e.equipamentos.inversor.id, e.equipamentos.bateria?.id]);
}

function falhar(id: number, msg: string): never {
  redirect(`/propostas/${id}?erro=${encodeURIComponent(msg)}&en=${Date.now()}`);
}

async function custoEquip(id?: number) {
  if (!id) return null;
  const [e] = await db.select().from(schema.equipamentos).where(eq(schema.equipamentos.id, id));
  return e ? e.precoCusto * (1 + e.impostosPct) * (1 + e.fretePct) : null;
}

/** Recarrega do catálogo o custo dos equipamentos selecionados (o cliente nunca define custo). */
async function aplicarCustosCatalogo(e: EstadoProposta): Promise<EstadoProposta> {
  const [m, i, b] = await Promise.all([custoEquip(e.equipamentos.modulo.id), custoEquip(e.equipamentos.inversor.id), custoEquip(e.equipamentos.bateria?.id)]);
  return {
    ...e,
    equipamentos: {
      modulo: { ...e.equipamentos.modulo, custo: m ?? e.equipamentos.modulo.custo },
      inversor: { ...e.equipamentos.inversor, custo: i ?? e.equipamentos.inversor.custo },
      bateria: e.equipamentos.bateria ? { ...e.equipamentos.bateria, custo: b ?? e.equipamentos.bateria.custo } : undefined,
    },
  };
}

export async function criarProposta(fd: FormData) {
  const s = await exigirSessao("dimensionamento");
  const clienteId = Number(fd.get("clienteId"));
  const tipo = fd.get("tipo") === "off_grid" ? "off_grid" : "on_grid";
  const contaId = Number(fd.get("contaId")) || null;
  if (!clienteId) return falharUsuario("Selecione o cliente.");
  const [comercial, premissas, custos] = await Promise.all([lerConfigComercial(), lerPremissas(), lerCustosInstalacao()]);
  const estado = estadoInicial(tipo, new Date().getFullYear() + 1);
  estado.comercial = { ...estado.comercial, ...comercial, comissoesFixas: 0, precoNegociado: null };
  estado.premissas = premissas;
  estado.parametrosCustos = { ...custos.valores };
  const [cli] = await db.select().from(schema.clientes).where(eq(schema.clientes.id, clienteId));
  if (!cli) return falharUsuario("Cliente não encontrado.");
  if (contaId && tipo === "off_grid") return falharUsuario("Conta de energia se aplica a sistemas On Grid. Para Off Grid, deixe \"Sem conta\".");
  if (contaId) {
    const [c] = await db.select().from(schema.contasEnergia).where(eq(schema.contasEnergia.id, contaId));
    if (c?.status !== "validada") return falharUsuario("Use uma conta de energia validada.");
    if (c.clienteId !== clienteId) return falharUsuario("A conta de energia escolhida pertence a outro cliente.");
    const d = c.dados as DadosConta;
    const der = derivadosConta(d);
    estado.consumoMensal = d.historico.map((v) => v || der.medio || 0);
    if (d.tipoLigacao && ["monofasico", "bifasico", "trifasico"].includes(d.tipoLigacao)) estado.onGrid.tipoLigacao = d.tipoLigacao as never;
    estado.onGrid.tarifaKwh = Number((der.tarifaComTributos ?? der.custoEfetivo ?? 0).toFixed(4));
    estado.onGrid.fioBKwh = Number((der.fioBComTributos ?? 0).toFixed(4));
    estado.onGrid.cip = d.cip ?? 0;
  }
  // Código definitivo usa o id gerado pelo banco: único mesmo com cadastros simultâneos ou exclusões.
  const codigo = "3L-PENDENTE";
  const [p] = await db
    .insert(schema.propostas)
    .values({
      codigo,
      clienteId,
      contaId,
      tipoSistema: tipo,
      titulo: `${tipo === "on_grid" ? "Sistema On Grid" : "Sistema Off Grid"} – ${cli?.nome ?? ""}`,
      vendedorId: cli?.responsavelComercialId ?? s.uid,
      dimensionamento: { estado } as never,
    })
    .returning({ id: schema.propostas.id });
  await db.update(schema.propostas).set({ codigo: `3L-${new Date().getFullYear()}-${String(p.id).padStart(4, "0")}` }).where(eq(schema.propostas.id, p.id));
  await auditar(s.uid, "criar", "proposta", p.id);
  redirect(`/propostas/${p.id}`);
}

export async function salvarProposta(id: number, estadoCliente: EstadoProposta, condicoesPagamento: string, validadeDias: number) {
  const s = await exigirSessao("propostas");
  if (!Number.isSafeInteger(id) || id <= 0) return { erro: "Proposta inválida." };
  if (!Number.isInteger(validadeDias) || validadeDias < 1 || validadeDias > 365) return { erro: "A validade da proposta deve ficar entre 1 e 365 dias." };
  condicoesPagamento = String(condicoesPagamento ?? "").slice(0, 2000);
  if (!estadoCliente || typeof estadoCliente !== "object" || !estadoCliente.equipamentos || !estadoCliente.comercial) return { erro: "Dados da proposta inválidos." };
  const [p] = await db.select().from(schema.propostas).where(eq(schema.propostas.id, id));
  if (!p) return { erro: "Proposta não encontrada." };
  if (p.statusComercial === "aprovada") return { erro: "Proposta com venda aprovada não pode ser alterada. Crie uma nova versão." };
  const gravado = (p.dimensionamento as { estado: EstadoProposta }).estado;
  let estado = pode(s.perfil, "custos") ? estadoCliente : mesclarSensiveis(estadoCliente, gravado);
  if (!pode(s.perfil, "dimensionamento")) estado = { ...gravado, comercial: { ...gravado.comercial, precoNegociado: estadoCliente.comercial.precoNegociado } };
  estado = await aplicarCustosCatalogo(estado);
  const resultado = calcularProposta(estado);
  const novaVersao = p.versao + 1;
  const abaixo = resultado.precificacao ? resultado.precificacao.precoFinal < resultado.precificacao.precoMinimo - 0.005 : false;
  const statusComercial = abaixo && !pode(s.perfil, "aprovacao_margem") ? "aguardando_aprovacao" : p.statusComercial === "aguardando_aprovacao" ? "negociacao" : p.statusComercial;
  await db.transaction(async (tx) => {
    await tx
      .update(schema.propostas)
      .set({
        versao: novaVersao,
        dimensionamento: { estado, resultado: { onGrid: resultado.onGrid, offGrid: resultado.offGrid, kwp: resultado.kwp, geracaoMensal: resultado.geracaoMensal, geracaoAnual: resultado.geracaoAnual, erros: resultado.erros } } as never,
        custos: { itens: resultado.itens } as never,
        precificacao: (resultado.precificacao ?? null) as never,
        viabilidade: (resultado.viabilidade ?? null) as never,
        // alteração técnica volta o status para preliminar
        statusTecnico: assinaturaTecnica(gravado) !== assinaturaTecnica(estado) && p.statusTecnico === "aprovado" ? "em_analise" : p.statusTecnico,
        statusComercial,
        condicoesPagamento,
        validadeDias,
        atualizadoEm: new Date(),
      })
      .where(eq(schema.propostas.id, id));
    await tx.insert(schema.versoesProposta).values({ propostaId: id, versao: novaVersao, snapshot: { estado, resultado } as never, usuarioId: s.uid });
  });
  await auditar(s.uid, "salvar_versao", "proposta", id, { versao: novaVersao, precoFinal: resultado.precificacao?.precoFinal });
  revalidatePath(`/propostas/${id}`);
  return { ok: true, versao: novaVersao, aguardandoAprovacao: statusComercial === "aguardando_aprovacao" };
}

export async function alterarStatusTecnico(fd: FormData) {
  const s = await exigirSessao("propostas");
  const id = Number(fd.get("id"));
  const status = String(fd.get("status"));
  if (!["preliminar", "em_analise", "aprovado", "reprovado"].includes(status)) return falhar(id, "Status inválido.");
  if ((status === "aprovado" || status === "reprovado") && !pode(s.perfil, "aprovacao_tecnica"))
    return falhar(id, "Somente o responsável técnico (Engenharia) pode aprovar ou reprovar o dimensionamento.");
  if (status === "aprovado") {
    const [p] = await db.select().from(schema.propostas).where(eq(schema.propostas.id, id));
    const erros = (p?.dimensionamento as { resultado?: { erros?: string[] } })?.resultado?.erros ?? ["Dimensionamento não calculado."];
    if (!(p?.dimensionamento as { resultado?: unknown })?.resultado || erros.length) return falhar(id, "Corrija as pendências do dimensionamento antes de aprovar.");
  }
  await db.update(schema.propostas).set({ statusTecnico: status, atualizadoEm: new Date() }).where(eq(schema.propostas.id, id));
  await auditar(s.uid, "status_tecnico", "proposta", id, { status });
  revalidatePath(`/propostas/${id}`);
}

export async function alterarStatusComercial(fd: FormData) {
  const s = await exigirSessao("propostas");
  const id = Number(fd.get("id"));
  const status = String(fd.get("status"));
  const [p] = await db.select().from(schema.propostas).where(eq(schema.propostas.id, id));
  if (!p) return falhar(id, "Proposta não encontrada.");
  const pr = p.precificacao as { precoFinal: number; precoMinimo: number; dre: never } | null;
  if (status === p.statusComercial) return;
  if (p.statusComercial === "aprovada" && status !== "perdida")
    return falhar(id, "Venda já aprovada: para alterar, crie uma nova versão da proposta (ou marque como perdida, se o negócio foi cancelado).");
  if (status === "aprovada") {
    if (p.statusTecnico !== "aprovado") return falhar(id, "A venda só pode ser aprovada após a aprovação técnica do dimensionamento.");
    if (!pr) return falhar(id, "Precificação não calculada.");
    if (pr.precoFinal < pr.precoMinimo - 0.005 && !pode(s.perfil, "aprovacao_margem"))
      return falhar(id, "Preço abaixo da margem mínima: requer aprovação da diretoria.");
  }
  if (status === "liberar_margem") {
    if (!pode(s.perfil, "aprovacao_margem")) return falhar(id, "Somente a diretoria aprova margens abaixo do limite.");
    await db.update(schema.propostas).set({ statusComercial: "negociacao", atualizadoEm: new Date() }).where(eq(schema.propostas.id, id));
    await auditar(s.uid, "aprovar_margem", "proposta", id, { precoFinal: pr?.precoFinal });
    revalidatePath(`/propostas/${id}`);
    return;
  }
  if (!["rascunho", "enviada", "negociacao", "aprovada", "perdida"].includes(status)) return falhar(id, "Status inválido.");
  if (p.statusComercial === "aguardando_aprovacao" && status !== "perdida" && !pode(s.perfil, "aprovacao_margem"))
    return falhar(id, "Proposta aguardando aprovação de margem pela diretoria.");
  await db.update(schema.propostas).set({ statusComercial: status, atualizadoEm: new Date() }).where(eq(schema.propostas.id, id));
  if (status === "aprovada" && pr) await gerarComissoes(id, p.vendedorId, pr.dre, (p.dimensionamento as { estado: EstadoProposta }).estado.comercial.parcelaServicos);
  if (status === "perdida") {
    await db
      .update(schema.comissoes)
      .set({ status: "cancelada", atualizadoEm: new Date() })
      .where(and(eq(schema.comissoes.propostaId, id), inArray(schema.comissoes.status, ["prevista", "venda_aprovada", "contrato_assinado", "provisionada"])));
  }
  await auditar(s.uid, "status_comercial", "proposta", id, { status });
  revalidatePath(`/propostas/${id}`);
}

async function gerarComissoes(propostaId: number, vendedorId: number | null, dre: never, parcelaServicos: number) {
  const existentes = await db.select().from(schema.comissoes).where(eq(schema.comissoes.propostaId, propostaId));
  if (existentes.some((c) => c.status !== "cancelada")) return;
  const cfg = await lerConfigComercial();
  const [v] = vendedorId ? await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, vendedorId)) : [];
  for (const regra of cfg.regrasComissao) {
    const c = calcularComissao(regra, dre, parcelaServicos);
    await db.insert(schema.comissoes).values({
      propostaId,
      beneficiarioId: v?.id ?? null,
      beneficiarioNome: v?.nome ?? "Sem vendedor",
      regraNome: regra.nome,
      base: regra.base,
      valorBase: Math.round(c.base * 100) / 100,
      percentual: c.percentualAplicado,
      valor: Math.round(c.valor * 100) / 100,
      status: "venda_aprovada",
    });
  }
}

export async function novaVersaoAPartirDeAprovada(fd: FormData) {
  const s = await exigirSessao("dimensionamento");
  const id = Number(fd.get("id"));
  const [p] = await db.select().from(schema.propostas).where(eq(schema.propostas.id, id));
  if (!p) return falharUsuario("Proposta não encontrada.");
  const [n] = await db
    .insert(schema.propostas)
    .values({ ...p, id: undefined, codigo: `${p.codigo}-R`, versao: 1, statusComercial: "rascunho", statusTecnico: "preliminar", criadoEm: new Date(), atualizadoEm: new Date() })
    .returning({ id: schema.propostas.id });
  await auditar(s.uid, "duplicar", "proposta", n.id, { origem: id });
  redirect(`/propostas/${n.id}`);
}
