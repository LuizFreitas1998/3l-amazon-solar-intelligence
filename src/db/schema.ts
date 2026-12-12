import { pgTable, serial, text, integer, boolean, timestamp, jsonb, doublePrecision, uniqueIndex, customType } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const usuarios = pgTable(
  "usuarios",
  {
    id: serial("id").primaryKey(),
    nome: text("nome").notNull(),
    email: text("email").notNull(),
    senhaHash: text("senha_hash").notNull(),
    perfil: text("perfil").notNull(), // ver src/lib/permissions.ts
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("usuarios_email_idx").on(t.email)],
);

export const auditoria = pgTable("auditoria", {
  id: serial("id").primaryKey(),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  acao: text("acao").notNull(),
  entidade: text("entidade").notNull(),
  entidadeId: integer("entidade_id"),
  detalhes: jsonb("detalhes"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const clientes = pgTable("clientes", {
  id: serial("id").primaryKey(),
  tipoPessoa: text("tipo_pessoa").notNull(), // PF | PJ
  nome: text("nome").notNull(),
  documento: text("documento"),
  email: text("email"),
  telefone: text("telefone"),
  whatsapp: text("whatsapp"),
  endereco: text("endereco"),
  cidade: text("cidade"),
  uf: text("uf"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  segmento: text("segmento").notNull().default("residencial"),
  statusComercial: text("status_comercial").notNull().default("prospeccao"),
  responsavelComercialId: integer("responsavel_comercial_id").references(() => usuarios.id),
  responsavelTecnicoId: integer("responsavel_tecnico_id").references(() => usuarios.id),
  observacoes: text("observacoes"),
  ficticio: boolean("ficticio").notNull().default(false),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const unidadesConsumidoras = pgTable("unidades_consumidoras", {
  id: serial("id").primaryKey(),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id, { onDelete: "cascade" }),
  numero: text("numero").notNull(),
  concessionaria: text("concessionaria"),
  grupo: text("grupo"), // A | B
  subgrupo: text("subgrupo"),
  modalidade: text("modalidade"),
  tipoLigacao: text("tipo_ligacao"),
  endereco: text("endereco"),
});

export const contasEnergia = pgTable("contas_energia", {
  id: serial("id").primaryKey(),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id, { onDelete: "cascade" }),
  ucId: integer("uc_id").references(() => unidadesConsumidoras.id),
  referencia: text("referencia"), // mês/ano da fatura
  arquivoNome: text("arquivo_nome"),
  arquivoCaminho: text("arquivo_caminho"),
  arquivoMime: text("arquivo_mime"),
  dados: jsonb("dados").notNull(), // DadosConta
  confianca: jsonb("confianca"), // { campo: 0..1 } quando extraído por IA
  origem: text("origem").notNull().default("manual"), // manual | ia
  status: text("status").notNull().default("pendente_validacao"), // pendente_validacao | validada
  validadoPorId: integer("validado_por_id").references(() => usuarios.id),
  validadoEm: timestamp("validado_em", { withTimezone: true }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const equipamentos = pgTable("equipamentos", {
  id: serial("id").primaryKey(),
  tipo: text("tipo").notNull(),
  fabricante: text("fabricante").notNull(),
  modelo: text("modelo").notNull(),
  sku: text("sku"),
  especificacoes: jsonb("especificacoes").notNull().default({}),
  certificacoes: text("certificacoes"),
  fornecedor: text("fornecedor"),
  precoCusto: doublePrecision("preco_custo").notNull().default(0),
  impostosPct: doublePrecision("impostos_pct").notNull().default(0),
  fretePct: doublePrecision("frete_pct").notNull().default(0),
  prazoEntregaDias: integer("prazo_entrega_dias"),
  garantiaAnos: doublePrecision("garantia_anos"),
  disponivel: boolean("disponivel").notNull().default(true),
  ficticio: boolean("ficticio").notNull().default(false),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const historicoPrecos = pgTable("historico_precos", {
  id: serial("id").primaryKey(),
  equipamentoId: integer("equipamento_id").notNull().references(() => equipamentos.id, { onDelete: "cascade" }),
  preco: doublePrecision("preco").notNull(),
  registradoEm: timestamp("registrado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const propostas = pgTable("propostas", {
  id: serial("id").primaryKey(),
  codigo: text("codigo").notNull(),
  versao: integer("versao").notNull().default(1),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id),
  ucId: integer("uc_id").references(() => unidadesConsumidoras.id),
  contaId: integer("conta_id").references(() => contasEnergia.id),
  tipoSistema: text("tipo_sistema").notNull(), // on_grid | off_grid
  titulo: text("titulo"),
  statusTecnico: text("status_tecnico").notNull().default("preliminar"),
  statusComercial: text("status_comercial").notNull().default("rascunho"),
  vendedorId: integer("vendedor_id").references(() => usuarios.id),
  dimensionamento: jsonb("dimensionamento"), // { entrada, resultado, irradiacao }
  custos: jsonb("custos"), // PrecificacaoInput
  precificacao: jsonb("precificacao"), // PrecificacaoResult
  viabilidade: jsonb("viabilidade"), // { entrada, resultado }
  condicoesPagamento: text("condicoes_pagamento"),
  validadeDias: integer("validade_dias").notNull().default(15),
  ficticio: boolean("ficticio").notNull().default(false),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const versoesProposta = pgTable("versoes_proposta", {
  id: serial("id").primaryKey(),
  propostaId: integer("proposta_id").notNull().references(() => propostas.id, { onDelete: "cascade" }),
  versao: integer("versao").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const regrasComissao = pgTable("regras_comissao", {
  id: serial("id").primaryKey(),
  nome: text("nome").notNull(),
  regra: jsonb("regra").notNull(), // RegraComissao
  ativo: boolean("ativo").notNull().default(true),
});

export const comissoes = pgTable("comissoes", {
  id: serial("id").primaryKey(),
  propostaId: integer("proposta_id").notNull().references(() => propostas.id, { onDelete: "cascade" }),
  beneficiarioId: integer("beneficiario_id").references(() => usuarios.id),
  beneficiarioNome: text("beneficiario_nome").notNull(),
  regraNome: text("regra_nome").notNull(),
  base: text("base").notNull(),
  valorBase: doublePrecision("valor_base").notNull(),
  percentual: doublePrecision("percentual"),
  valor: doublePrecision("valor").notNull(),
  valorRecebidoCliente: doublePrecision("valor_recebido_cliente").notNull().default(0),
  valorPago: doublePrecision("valor_pago").notNull().default(0),
  status: text("status").notNull().default("prevista"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const configuracoes = pgTable("configuracoes", {
  chave: text("chave").primaryKey(),
  valor: jsonb("valor").notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

/** Documentos enviados (contas de energia), guardados no próprio banco: não dependem de disco do servidor. */
export const arquivos = pgTable("arquivos", {
  id: text("id").primaryKey(),
  pasta: text("pasta").notNull(),
  mime: text("mime").notNull(),
  tamanho: integer("tamanho").notNull(),
  dados: bytea("dados").notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

/** Cada tentativa de atualização de catálogo de fornecedor (rotina diária ou manual). Sem segredos. */
export const catalogoConsultas = pgTable("catalogo_consultas", {
  id: serial("id").primaryKey(),
  fornecedor: text("fornecedor").notNull(), // "Aldo Solar" | "Belenus" | "Fotus"
  origem: text("origem").notNull(), // rotina_diaria | manual
  status: text("status").notNull(), // em_andamento | sucesso | falha | depende_de_api | nao_configurado
  codigo: text("codigo"), // credencial_invalida | acao_humana | indisponivel | limite | formato_alterado
  mensagem: text("mensagem"),
  itens: integer("itens").notNull().default(0),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  iniciadoEm: timestamp("iniciado_em", { withTimezone: true }).notNull().defaultNow(),
  concluidoEm: timestamp("concluido_em", { withTimezone: true }),
});

/** Catálogo vigente por fornecedor: um registro por SKU (ou descrição), com a data da consulta que o trouxe. */
export const catalogoItens = pgTable(
  "catalogo_itens",
  {
    id: serial("id").primaryKey(),
    fornecedor: text("fornecedor").notNull(),
    chave: text("chave").notNull(), // SKU ou descrição normalizada
    dados: jsonb("dados").notNull(), // ItemCatalogo
    preco: doublePrecision("preco"),
    consultadoEm: timestamp("consultado_em", { withTimezone: true }).notNull(),
    consultaId: integer("consulta_id").references(() => catalogoConsultas.id),
  },
  (t) => [uniqueIndex("catalogo_itens_forn_chave_idx").on(t.fornecedor, t.chave)],
);
