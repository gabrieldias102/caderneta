CREATE TABLE "assinaturas" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"plano" text DEFAULT 'gratis' NOT NULL,
	"status" text DEFAULT 'ativa' NOT NULL,
	"valido_ate" timestamp with time zone,
	"provedor" text,
	"provedor_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consentimentos" (
	"user_id" uuid NOT NULL,
	"documento" text NOT NULL,
	"versao" text NOT NULL,
	"aceito_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consentimentos_user_id_documento_versao_pk" PRIMARY KEY("user_id","documento","versao")
);
--> statement-breakpoint
CREATE TABLE "exclusoes" (
	"user_id" uuid NOT NULL,
	"colecao" text NOT NULL,
	"id" text NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "exclusoes_user_id_colecao_id_pk" PRIMARY KEY("user_id","colecao","id")
);
--> statement-breakpoint
CREATE TABLE "tokens_email" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"usado_em" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "uso" (
	"user_id" uuid NOT NULL,
	"recurso" text NOT NULL,
	"periodo" text NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "uso_user_id_recurso_periodo_pk" PRIMARY KEY("user_id","recurso","periodo")
);
--> statement-breakpoint
ALTER TABLE "categorias" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "contas" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "importacoes" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orcamentos" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "perfis" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "perfis" ADD COLUMN "perfil_rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "perfis" ADD COLUMN "reset_rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "regras" ADD COLUMN "rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_verificado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimentos" ADD CONSTRAINT "consentimentos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exclusoes" ADD CONSTRAINT "exclusoes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tokens_email" ADD CONSTRAINT "tokens_email_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uso" ADD CONSTRAINT "uso_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exclusoes_user_rev_idx" ON "exclusoes" USING btree ("user_id","rev");--> statement-breakpoint
CREATE INDEX "tokens_email_user_idx" ON "tokens_email" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "lancamentos_user_rev_idx" ON "lancamentos" USING btree ("user_id","rev");