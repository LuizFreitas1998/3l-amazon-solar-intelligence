CREATE TABLE "auditoria" (
	"id" serial PRIMARY KEY NOT NULL,
	"usuario_id" integer,
	"acao" text NOT NULL,
	"entidade" text NOT NULL,
	"entidade_id" integer,
	"detalhes" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" serial PRIMARY KEY NOT NULL,
	"tipo_pessoa" text NOT NULL,
	"nome" text NOT NULL,
	"documento" text,
	"email" text,
	"telefone" text,
	"whatsapp" text,
	"endereco" text,
	"cidade" text,
	"uf" text,
	"latitude" double precision,
	"longitude" double precision,
	"segmento" text DEFAULT 'residencial' NOT NULL,
	"status_comercial" text DEFAULT 'prospeccao' NOT NULL,
	"responsavel_comercial_id" integer,
	"responsavel_tecnico_id" integer,
	"observacoes" text,
	"ficticio" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comissoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"proposta_id" integer NOT NULL,
	"beneficiario_id" integer,
	"beneficiario_nome" text NOT NULL,
	"regra_nome" text NOT NULL,
	"base" text NOT NULL,
	"valor_base" double precision NOT NULL,
	"percentual" double precision,
	"valor" double precision NOT NULL,
	"valor_recebido_cliente" double precision DEFAULT 0 NOT NULL,
	"valor_pago" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'prevista' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuracoes" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contas_energia" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente_id" integer NOT NULL,
	"uc_id" integer,
	"referencia" text,
	"arquivo_nome" text,
	"arquivo_caminho" text,
	"arquivo_mime" text,
	"dados" jsonb NOT NULL,
	"confianca" jsonb,
	"origem" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'pendente_validacao' NOT NULL,
	"validado_por_id" integer,
	"validado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equipamentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"tipo" text NOT NULL,
	"fabricante" text NOT NULL,
	"modelo" text NOT NULL,
	"sku" text,
	"especificacoes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"certificacoes" text,
	"fornecedor" text,
	"preco_custo" double precision DEFAULT 0 NOT NULL,
	"impostos_pct" double precision DEFAULT 0 NOT NULL,
	"frete_pct" double precision DEFAULT 0 NOT NULL,
	"prazo_entrega_dias" integer,
	"garantia_anos" double precision,
	"disponivel" boolean DEFAULT true NOT NULL,
	"ficticio" boolean DEFAULT false NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "historico_precos" (
	"id" serial PRIMARY KEY NOT NULL,
	"equipamento_id" integer NOT NULL,
	"preco" double precision NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "propostas" (
	"id" serial PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"cliente_id" integer NOT NULL,
	"uc_id" integer,
	"conta_id" integer,
	"tipo_sistema" text NOT NULL,
	"titulo" text,
	"status_tecnico" text DEFAULT 'preliminar' NOT NULL,
	"status_comercial" text DEFAULT 'rascunho' NOT NULL,
	"vendedor_id" integer,
	"dimensionamento" jsonb,
	"custos" jsonb,
	"precificacao" jsonb,
	"viabilidade" jsonb,
	"condicoes_pagamento" text,
	"validade_dias" integer DEFAULT 15 NOT NULL,
	"ficticio" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "regras_comissao" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"regra" jsonb NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unidades_consumidoras" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente_id" integer NOT NULL,
	"numero" text NOT NULL,
	"concessionaria" text,
	"grupo" text,
	"subgrupo" text,
	"modalidade" text,
	"tipo_ligacao" text,
	"endereco" text
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text NOT NULL,
	"perfil" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "versoes_proposta" (
	"id" serial PRIMARY KEY NOT NULL,
	"proposta_id" integer NOT NULL,
	"versao" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"usuario_id" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_responsavel_comercial_id_usuarios_id_fk" FOREIGN KEY ("responsavel_comercial_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_responsavel_tecnico_id_usuarios_id_fk" FOREIGN KEY ("responsavel_tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissoes" ADD CONSTRAINT "comissoes_proposta_id_propostas_id_fk" FOREIGN KEY ("proposta_id") REFERENCES "public"."propostas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissoes" ADD CONSTRAINT "comissoes_beneficiario_id_usuarios_id_fk" FOREIGN KEY ("beneficiario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contas_energia" ADD CONSTRAINT "contas_energia_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contas_energia" ADD CONSTRAINT "contas_energia_uc_id_unidades_consumidoras_id_fk" FOREIGN KEY ("uc_id") REFERENCES "public"."unidades_consumidoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contas_energia" ADD CONSTRAINT "contas_energia_validado_por_id_usuarios_id_fk" FOREIGN KEY ("validado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historico_precos" ADD CONSTRAINT "historico_precos_equipamento_id_equipamentos_id_fk" FOREIGN KEY ("equipamento_id") REFERENCES "public"."equipamentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_uc_id_unidades_consumidoras_id_fk" FOREIGN KEY ("uc_id") REFERENCES "public"."unidades_consumidoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_conta_id_contas_energia_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas_energia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas" ADD CONSTRAINT "propostas_vendedor_id_usuarios_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unidades_consumidoras" ADD CONSTRAINT "unidades_consumidoras_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "versoes_proposta" ADD CONSTRAINT "versoes_proposta_proposta_id_propostas_id_fk" FOREIGN KEY ("proposta_id") REFERENCES "public"."propostas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "versoes_proposta" ADD CONSTRAINT "versoes_proposta_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_email_idx" ON "usuarios" USING btree ("email");