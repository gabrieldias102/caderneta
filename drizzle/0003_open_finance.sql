CREATE TABLE "conexoes" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	"provedor" text DEFAULT 'pluggy' NOT NULL,
	"conector" text NOT NULL,
	"conector_id" integer,
	"imagem" text,
	"cor" text,
	"status" text NOT NULL,
	"execucao" text,
	"erro" text,
	"consentimento_ate" timestamp with time zone,
	"sincronizada_em" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conexoes_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "investimentos" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	"conexao_id" text NOT NULL,
	"nome" text NOT NULL,
	"tipo" text NOT NULL,
	"subtipo" text,
	"saldo" numeric(14, 2) NOT NULL,
	"instituicao" text,
	"vencimento" date,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "investimentos_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "contas" ADD COLUMN "conexao_id" text;--> statement-breakpoint
ALTER TABLE "contas" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "conexoes" ADD CONSTRAINT "conexoes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investimentos" ADD CONSTRAINT "investimentos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conexoes_id_idx" ON "conexoes" USING btree ("id");--> statement-breakpoint
CREATE UNIQUE INDEX "contas_user_external_idx" ON "contas" USING btree ("user_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lancamentos_user_external_idx" ON "lancamentos" USING btree ("user_id","external_id");