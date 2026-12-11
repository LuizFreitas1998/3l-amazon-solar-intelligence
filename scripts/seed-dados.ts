/**
 * Dados demonstrativos — TODOS FICTÍCIOS (marcados com ficticio = true).
 * Uso: npm run db:seed   (requer DATABASE_URL; apaga e recria os dados demo)
 * Usuários demo usam a senha definida em SEED_SENHA (padrão abaixo). Troque antes de produção.
 */
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, schema, fecharDb } from "../src/db";
import { calcularProposta, estadoInicial, type EstadoProposta } from "../src/lib/proposta";
import { calcularComissao } from "../src/lib/engine/commissions";
import type { ParametrosCustos } from "../src/lib/engine/bom";
import { CONFIG_COMERCIAL_PADRAO, PREMISSAS_PADRAO, type DadosConta } from "../src/lib/domain";

const SENHA = process.env.SEED_SENHA ?? "Solar3L@demo2026";

/** Custos de instalação FICTÍCIOS, só para o ambiente de demonstração. Os reais são definidos em Configurações. */
const CUSTOS_INSTALACAO_DEMO: ParametrosCustos = {
  estruturaPorModulo: 120,
  caboSolarPorModulo: 4,
  precoCaboSolarM: 6.5,
  conectoresPorModulo: 0.5,
  precoConectorPar: 18,
  protecaoDcPorInversor: 650,
  materiaisAcPorKwp: 180,
  monitoramento: 0,
  engenhariaFixa: 900,
  engenhariaPorKwp: 60,
  maoDeObraPorKwp: 450,
  mobilizacao: 400,
  fretePctKit: 0.03,
  seguroPctKit: 0.005,
  administrativoPctDireto: 0.03,
  garantiaPctKit: 0.01,
};

/** Recria os dados de demonstração (fictícios). `forcar` apaga dados existentes. */
export async function semear(forcar = false) {
  const existe = await db.select().from(schema.usuarios).limit(1);
  if (existe.length && !forcar) {
    console.log("Banco já possui dados. Use `npm run db:seed -- --forcar` para recriar os dados demo.");
    return;
  }
  await db.execute(
    sql`TRUNCATE arquivos, comissoes, versoes_proposta, propostas, contas_energia, unidades_consumidoras, clientes, historico_precos, equipamentos, auditoria, configuracoes, regras_comissao, usuarios RESTART IDENTITY CASCADE`,
  );
  const hash = await bcrypt.hash(SENHA, 12);
  const usuarios = await db
    .insert(schema.usuarios)
    .values([
      { nome: "Administrador Demo", email: "admin@demo.3lamazon", perfil: "administrador", senhaHash: hash },
      { nome: "Diretoria Demo", email: "diretoria@demo.3lamazon", perfil: "diretoria", senhaHash: hash },
      { nome: "Engenheira Demo", email: "engenharia@demo.3lamazon", perfil: "engenharia", senhaHash: hash },
      { nome: "Vendedor Demo", email: "comercial@demo.3lamazon", perfil: "comercial", senhaHash: hash },
      { nome: "Financeiro Demo", email: "financeiro@demo.3lamazon", perfil: "financeiro", senhaHash: hash },
    ])
    .returning();
  const u = Object.fromEntries(usuarios.map((x) => [x.perfil, x]));

  const eq_ = await db
    .insert(schema.equipamentos)
    .values([
      { tipo: "modulo", fabricante: "SolDemo", modelo: "SD-585M Bifacial", sku: "DEMO-MOD-585", fornecedor: "Distribuidora Fictícia", especificacoes: { potenciaWp: 585, areaM2: 2.58, voc: 52.1, isc: 14.1, coefVoc: -0.0025 }, precoCusto: 520, garantiaAnos: 12, ficticio: true },
      { tipo: "modulo", fabricante: "SolDemo", modelo: "SD-610M", sku: "DEMO-MOD-610", fornecedor: "Distribuidora Fictícia", especificacoes: { potenciaWp: 610, areaM2: 2.7, voc: 53.4, isc: 14.4 }, precoCusto: 560, garantiaAnos: 12, ficticio: true },
      { tipo: "inversor_string", fabricante: "InverDemo", modelo: "ID-5K", sku: "DEMO-INV-5K", fornecedor: "Distribuidora Fictícia", especificacoes: { potenciaKw: 5, mppts: 2, vmaxDc: 600, imaxMppt: 16 }, precoCusto: 4200, garantiaAnos: 10, ficticio: true },
      { tipo: "inversor_string", fabricante: "InverDemo", modelo: "ID-10K", sku: "DEMO-INV-10K", fornecedor: "Distribuidora Fictícia", especificacoes: { potenciaKw: 10, mppts: 2, vmaxDc: 1100, imaxMppt: 20 }, precoCusto: 7900, garantiaAnos: 10, ficticio: true },
      { tipo: "inversor_string", fabricante: "InverDemo", modelo: "ID-50K", sku: "DEMO-INV-50K", fornecedor: "Distribuidora Fictícia", especificacoes: { potenciaKw: 50, mppts: 4, vmaxDc: 1100, imaxMppt: 32 }, precoCusto: 26000, garantiaAnos: 10, ficticio: true },
      { tipo: "inversor_offgrid", fabricante: "InverDemo", modelo: "ID-OFF-5K 48V", sku: "DEMO-OFF-5K", fornecedor: "Distribuidora Fictícia", especificacoes: { potenciaKw: 5 }, precoCusto: 6800, garantiaAnos: 5, ficticio: true },
      { tipo: "bateria", fabricante: "BatDemo", modelo: "LFP 48V 100Ah", sku: "DEMO-BAT-48", fornecedor: "Distribuidora Fictícia", especificacoes: { capacidadeKwh: 4.8, tensaoV: 48, ciclos: 6000 }, precoCusto: 9500, garantiaAnos: 10, ficticio: true },
    ])
    .returning();
  for (const e of eq_) await db.insert(schema.historicoPrecos).values({ equipamentoId: e.id, preco: e.precoCusto });
  const equip = (modelo: string) => {
    const e = eq_.find((x) => x.modelo === modelo)!;
    const sp = e.especificacoes as Record<string, number>;
    return { id: e.id, descricao: `${e.fabricante} ${e.modelo}`, custo: e.precoCusto, garantiaAnos: e.garantiaAnos ?? undefined, ...sp };
  };

  const clientes = await db
    .insert(schema.clientes)
    .values([
      { tipoPessoa: "PF", nome: "Residência Exemplo (fictício)", documento: "000.000.000-00", cidade: "Manaus", uf: "AM", latitude: -3.119, longitude: -60.0217, segmento: "residencial", statusComercial: "cliente", responsavelComercialId: u.comercial.id, responsavelTecnicoId: u.engenharia.id, ficticio: true, telefone: "(92) 90000-0000", email: "cliente.residencial@exemplo.invalid" },
      { tipoPessoa: "PJ", nome: "Comércio Exemplo Ltda (fictício)", documento: "00.000.000/0001-00", cidade: "Manaus", uf: "AM", latitude: -3.1, longitude: -60.0, segmento: "comercial", statusComercial: "negociacao", responsavelComercialId: u.comercial.id, responsavelTecnicoId: u.engenharia.id, ficticio: true },
      { tipoPessoa: "PF", nome: "Sítio Exemplo (fictício)", cidade: "Presidente Figueiredo", uf: "AM", latitude: -2.03, longitude: -60.02, segmento: "rural", statusComercial: "proposta", responsavelComercialId: u.comercial.id, ficticio: true },
    ])
    .returning();

  const ucs = await db
    .insert(schema.unidadesConsumidoras)
    .values([
      { clienteId: clientes[0].id, numero: "0000001-DEMO", concessionaria: "Concessionária fictícia", grupo: "B", subgrupo: "B1", tipoLigacao: "bifasico" },
      { clienteId: clientes[1].id, numero: "0000002-DEMO", concessionaria: "Concessionária fictícia", grupo: "B", subgrupo: "B3", tipoLigacao: "trifasico" },
    ])
    .returning();

  const contaRes: DadosConta = {
    titular: clientes[0].nome, numeroUc: ucs[0].numero, concessionaria: "Concessionária fictícia", grupo: "B", subgrupo: "B1", modalidade: "Convencional", tipoLigacao: "bifasico",
    referencia: "10/2026", consumoMes: 610, historico: [520, 480, 500, 510, 540, 560, 600, 620, 610, 590, 560, 540],
    historicoMeses: ["11/25", "12/25", "01/26", "02/26", "03/26", "04/26", "05/26", "06/26", "07/26", "08/26", "09/26", "10/26"],
    te: 0.39, tusd: 0.42, fioB: 0.2, icms: 0.2, pis: 0.0108, cofins: 0.0497, cip: 25, valorTotal: 678.4, bandeira: "Verde",
  };
  const contaCom: DadosConta = {
    titular: clientes[1].nome, numeroUc: ucs[1].numero, concessionaria: "Concessionária fictícia", grupo: "B", subgrupo: "B3", modalidade: "Convencional", tipoLigacao: "trifasico",
    referencia: "10/2026", consumoMes: 6900, historico: [6200, 6000, 6400, 6500, 6800, 7000, 7200, 7300, 7100, 6900, 6700, 6500],
    te: 0.37, tusd: 0.4, fioB: 0.19, icms: 0.2, pis: 0.0108, cofins: 0.0497, cip: 120, valorTotal: 7020, bandeira: "Verde",
  };
  const contas = await db
    .insert(schema.contasEnergia)
    .values([
      { clienteId: clientes[0].id, ucId: ucs[0].id, referencia: "10/2026", dados: contaRes as never, status: "validada", validadoPorId: u.engenharia.id, validadoEm: new Date() },
      { clienteId: clientes[1].id, ucId: ucs[1].id, referencia: "10/2026", dados: contaCom as never, status: "validada", validadoPorId: u.engenharia.id, validadoEm: new Date() },
    ])
    .returning();

  await db.insert(schema.configuracoes).values({ chave: "custos_instalacao", valor: { valores: CUSTOS_INSTALACAO_DEMO, origem: "demonstracao" } as never });

  const hspFicticio = { hsp: [4.2, 4.3, 4.4, 4.3, 4.5, 4.8, 5.0, 5.3, 5.4, 5.1, 4.8, 4.4], fonte: "Valores ilustrativos (fictícios) para demonstração", referencia: "—", atualizadoEm: "2026-12-11", ficticio: true };
  const tarifa = (d: DadosConta) => (d.te! + d.tusd!) / (1 - d.icms! - d.pis! - d.cofins!);
  const fioB = (d: DadosConta) => d.fioB! / (1 - d.icms! - d.pis! - d.cofins!);

  function base(tipo: "on_grid" | "off_grid"): EstadoProposta {
    const e = estadoInicial(tipo, 2027);
    e.comercial = { ...e.comercial, ...CONFIG_COMERCIAL_PADRAO, comissoesFixas: 0, precoNegociado: null };
    e.premissas = { ...PREMISSAS_PADRAO };
    e.irradiacao = structuredClone(hspFicticio);
    e.parametrosCustos = { ...CUSTOS_INSTALACAO_DEMO };
    return e;
  }

  const e1 = base("on_grid");
  e1.consumoMensal = contaRes.historico;
  e1.onGrid = { ...e1.onGrid, tipoLigacao: "bifasico", tarifaKwh: tarifa(contaRes), fioBKwh: fioB(contaRes), cip: 25 };
  e1.equipamentos = { modulo: equip("SD-585M Bifacial"), inversor: equip("ID-5K") };

  const e2 = base("on_grid");
  e2.consumoMensal = contaCom.historico;
  e2.onGrid = { ...e2.onGrid, tipoLigacao: "trifasico", tarifaKwh: tarifa(contaCom), fioBKwh: fioB(contaCom), cip: 120, simultaneidade: 0.55 };
  e2.equipamentos = { modulo: equip("SD-610M"), inversor: equip("ID-50K") };
  e2.comercial.precoNegociado = null;

  const e3 = base("off_grid");
  e3.offGrid = {
    ...e3.offGrid,
    custoEvitadoKwh: 2.8,
    cargas: [
      { nome: "Geladeira", quantidade: 1, potenciaW: 150, horasDia: 10, simultaneidade: 1, fatorPartida: 5, essencial: true, fracaoNoturna: 0.5 },
      { nome: "Freezer", quantidade: 1, potenciaW: 200, horasDia: 8, simultaneidade: 1, fatorPartida: 5, essencial: true, fracaoNoturna: 0.5 },
      { nome: "Iluminação LED", quantidade: 12, potenciaW: 10, horasDia: 6, simultaneidade: 1, fatorPartida: 1, essencial: true, fracaoNoturna: 1 },
      { nome: "Bomba d'água 1/2 cv", quantidade: 1, potenciaW: 370, horasDia: 1.5, simultaneidade: 1, fatorPartida: 4, essencial: false, fracaoNoturna: 0 },
      { nome: "TV e roteador", quantidade: 1, potenciaW: 120, horasDia: 6, simultaneidade: 1, fatorPartida: 1, essencial: false, fracaoNoturna: 0.8 },
    ],
  };
  e3.equipamentos = { modulo: equip("SD-585M Bifacial"), inversor: equip("ID-OFF-5K 48V"), bateria: equip("LFP 48V 100Ah") };

  const defs: { e: EstadoProposta; cliente: number; conta: number | null; uc: number | null; st: string; sc: string; cond: string }[] = [
    { e: e1, cliente: clientes[0].id, conta: contas[0].id, uc: ucs[0].id, st: "aprovado", sc: "aprovada", cond: "30 % de sinal na assinatura, 60 % na entrega dos equipamentos e 10 % após a homologação." },
    { e: e2, cliente: clientes[1].id, conta: contas[1].id, uc: ucs[1].id, st: "em_analise", sc: "negociacao", cond: "Financiamento bancário ou 40 % de entrada + 3 parcelas." },
    { e: e3, cliente: clientes[2].id, conta: null, uc: null, st: "preliminar", sc: "rascunho", cond: "À vista com 5 % de desconto ou cartão em até 10x." },
  ];
  let n = 1;
  for (const d of defs) {
    const r = calcularProposta(d.e);
    if (r.erros.length) throw new Error(`Seed inválido: ${r.erros.join(" ")}`);
    const [p] = await db
      .insert(schema.propostas)
      .values({
        codigo: `3L-2026-${String(n++).padStart(4, "0")}`,
        clienteId: d.cliente,
        contaId: d.conta,
        ucId: d.uc,
        tipoSistema: d.e.tipo,
        titulo: "Proposta demonstrativa (fictícia)",
        statusTecnico: d.st,
        statusComercial: d.sc,
        vendedorId: u.comercial.id,
        dimensionamento: { estado: d.e, resultado: { onGrid: r.onGrid, offGrid: r.offGrid, kwp: r.kwp, geracaoMensal: r.geracaoMensal, geracaoAnual: r.geracaoAnual, erros: r.erros } } as never,
        custos: { itens: r.itens } as never,
        precificacao: r.precificacao as never,
        viabilidade: (r.viabilidade ?? null) as never,
        condicoesPagamento: d.cond,
        ficticio: true,
      })
      .returning();
    await db.insert(schema.versoesProposta).values({ propostaId: p.id, versao: 1, snapshot: { estado: d.e, resultado: r } as never, usuarioId: u.engenharia.id });
    if (d.sc === "aprovada" && r.precificacao) {
      const regra = CONFIG_COMERCIAL_PADRAO.regrasComissao[0];
      const c = calcularComissao(regra, r.precificacao.dre, d.e.comercial.parcelaServicos);
      await db.insert(schema.comissoes).values({ propostaId: p.id, beneficiarioId: u.comercial.id, beneficiarioNome: u.comercial.nome, regraNome: regra.nome, base: regra.base, valorBase: c.base, percentual: c.percentualAplicado, valor: c.valor, status: "contrato_assinado", valorRecebidoCliente: r.precificacao.precoFinal * 0.3 });
    }
    console.log(`Proposta ${p.codigo}: ${r.kwp.toFixed(2)} kWp, preço ${r.precificacao?.precoFinal.toFixed(2)}, payback ${r.viabilidade?.paybackSimples?.toFixed(2) ?? "—"}`);
  }
  await db.update(schema.clientes).set({ statusComercial: "cliente" }).where(eq(schema.clientes.id, clientes[0].id));
  console.log(`\nUsuários demo (senha: ${SENHA}):`);
  for (const x of usuarios) console.log(`  ${x.perfil.padEnd(14)} ${x.email}`);
  await fecharDb();
}
