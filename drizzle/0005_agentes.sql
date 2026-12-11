CREATE TABLE "agentes" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	"tipo" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"params" jsonb NOT NULL,
	"email" boolean DEFAULT false NOT NULL,
	"ultima_execucao" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agentes_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "avisos" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	"agente_id" text,
	"tipo" text NOT NULL,
	"chave" text NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"href" text,
	"lido" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avisos_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "agentes" ADD CONSTRAINT "agentes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "avisos_user_chave_idx" ON "avisos" USING btree ("user_id","chave");