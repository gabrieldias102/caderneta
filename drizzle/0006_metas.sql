CREATE TABLE "metas" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	"nome" text NOT NULL,
	"alvo" numeric(14, 2) NOT NULL,
	"prazo" date,
	"vinculo_tipo" text,
	"vinculo_id" text,
	"aportes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"criada_em" date NOT NULL,
	CONSTRAINT "metas_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "metas" ADD CONSTRAINT "metas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;