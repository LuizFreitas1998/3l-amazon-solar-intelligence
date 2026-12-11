CREATE TABLE "arquivos" (
	"id" text PRIMARY KEY NOT NULL,
	"pasta" text NOT NULL,
	"mime" text NOT NULL,
	"tamanho" integer NOT NULL,
	"dados" "bytea" NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
