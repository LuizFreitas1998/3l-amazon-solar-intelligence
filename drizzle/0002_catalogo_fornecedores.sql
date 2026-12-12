CREATE TABLE "catalogo_consultas" (
	"id" serial PRIMARY KEY NOT NULL,
	"fornecedor" text NOT NULL,
	"origem" text NOT NULL,
	"status" text NOT NULL,
	"codigo" text,
	"mensagem" text,
	"itens" integer DEFAULT 0 NOT NULL,
	"usuario_id" integer,
	"iniciado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluido_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "catalogo_itens" (
	"id" serial PRIMARY KEY NOT NULL,
	"fornecedor" text NOT NULL,
	"chave" text NOT NULL,
	"dados" jsonb NOT NULL,
	"preco" double precision,
	"consultado_em" timestamp with time zone NOT NULL,
	"consulta_id" integer
);
--> statement-breakpoint
ALTER TABLE "catalogo_consultas" ADD CONSTRAINT "catalogo_consultas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalogo_itens" ADD CONSTRAINT "catalogo_itens_consulta_id_catalogo_consultas_id_fk" FOREIGN KEY ("consulta_id") REFERENCES "public"."catalogo_consultas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "catalogo_itens_forn_chave_idx" ON "catalogo_itens" USING btree ("fornecedor","chave");