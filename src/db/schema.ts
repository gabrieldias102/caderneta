import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  uniqueIndex,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Aporte, Prefs } from "@/lib/types";

/**
 * Todas as tabelas de dados são particionadas por usuário: a chave primária é
 * (user_id, id), com ids gerados no cliente. Assim o app continua funcionando
 * com atualização otimista e cada usuário só enxerga o que é dele.
 */

const dinheiro = (name: string) =>
  numeric(name, { precision: 14, scale: 2, mode: "number" });

/**
 * Revisão da sincronização: cada transação que grava dados de um usuário pega o
 * próximo número do contador `perfis.rev` (que também serve de trava por
 * usuário) e marca as linhas com ele. O cliente pede "o que mudou desde N".
 */
const rev = () => bigint("rev", { mode: "number" }).notNull().default(0);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  nome: text("nome").notNull(),
  passwordHash: text("password_hash").notNull(),
  emailVerificadoEm: timestamp("email_verificado_em", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 do token do cookie — o token em si nunca é gravado. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Preferências e dados de perfil que não têm tabela própria. */
export const perfis = pgTable("perfis", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  prefs: jsonb("prefs").$type<Prefs>().notNull(),
  /** Grupo compartilhado (ainda local ao usuário — ver README). */
  grupo: jsonb("grupo").$type<unknown>(),
  resumoIA: jsonb("resumo_ia").$type<{ mes: string; texto: string }>(),
  /** Contador de revisões do usuário (ver `rev`). */
  rev: bigint("rev", { mode: "number" }).notNull().default(0),
  /** Revisão da última mudança em nome, prefs, grupo ou resumo. */
  perfilRev: bigint("perfil_rev", { mode: "number" }).notNull().default(0),
  /** Revisão em que os dados foram substituídos por inteiro: quem está antes recarrega tudo. */
  resetRev: bigint("reset_rev", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

const owned = {
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  id: text("id").notNull(),
  rev: rev(),
};

export const categorias = pgTable(
  "categorias",
  {
    ...owned,
    nome: text("nome").notNull(),
    ordem: integer("ordem").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const contas = pgTable(
  "contas",
  {
    ...owned,
    nome: text("nome").notNull(),
    tipo: text("tipo", { enum: ["conta", "cartao"] }).notNull(),
    sub: text("sub").notNull().default(""),
    banco: text("banco"),
    saldo: dinheiro("saldo"),
    ultimoExtrato: text("ultimo_extrato"),
    limite: dinheiro("limite"),
    faturaAtual: dinheiro("fatura_atual"),
    fechamento: date("fechamento"),
    vencimento: date("vencimento"),
    ordem: integer("ordem").notNull().default(0),
    /** Conexão (Open Finance) que mantém esta conta atualizada. */
    conexaoId: text("conexao_id"),
    /** Id da conta no provedor (Pluggy). */
    externalId: text("external_id"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    uniqueIndex("contas_user_external_idx").on(t.userId, t.externalId),
  ],
);

export const lancamentos = pgTable(
  "lancamentos",
  {
    ...owned,
    data: date("data").notNull(),
    descricaoOriginal: text("descricao_original").notNull().default(""),
    descricao: text("descricao").notNull(),
    estabelecimento: text("estabelecimento").notNull().default(""),
    valor: dinheiro("valor").notNull(),
    contaId: text("conta_id").notNull(),
    categoriaId: text("categoria_id"),
    tipo: text("tipo", { enum: ["fatura", "transferencia"] }),
    pixPessoaFisica: boolean("pix_pessoa_fisica"),
    parcelaAtual: integer("parcela_atual"),
    parcelaTotal: integer("parcela_total"),
    compartilhado: boolean("compartilhado").notNull().default(false),
    importacaoId: text("importacao_id"),
    origem: text("origem", {
      enum: ["arquivo", "manual", "exemplo", "openfinance"],
    }).notNull(),
    /** Id da transação no provedor (Pluggy); também liga um lançamento importado por arquivo. */
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("lancamentos_user_data_idx").on(t.userId, t.data),
    index("lancamentos_user_conta_idx").on(t.userId, t.contaId),
    index("lancamentos_user_rev_idx").on(t.userId, t.rev),
    uniqueIndex("lancamentos_user_external_idx").on(t.userId, t.externalId),
  ],
);

export const regras = pgTable(
  "regras",
  {
    ...owned,
    estabelecimento: text("estabelecimento").notNull(),
    categoriaId: text("categoria_id").notNull(),
    origem: text("origem").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const orcamentos = pgTable(
  "orcamentos",
  {
    userId: owned.userId,
    categoriaId: text("categoria_id").notNull(),
    limite: dinheiro("limite").notNull(),
    rev: rev(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.categoriaId] })],
);

export const importacoes = pgTable(
  "importacoes",
  {
    ...owned,
    arquivo: text("arquivo").notNull(),
    contaId: text("conta_id").notNull(),
    data: date("data").notNull(),
    total: integer("total").notNull(),
    ignorados: integer("ignorados").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const metas = pgTable(
  "metas",
  {
    ...owned,
    nome: text("nome").notNull(),
    alvo: dinheiro("alvo").notNull(),
    prazo: date("prazo"),
    vinculoTipo: text("vinculo_tipo", { enum: ["conta", "investimento"] }),
    vinculoId: text("vinculo_id"),
    aportes: jsonb("aportes").$type<Aporte[]>().notNull().default([]),
    criadaEm: date("criada_em").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

/** Limite de tentativas (login, cadastro, resumo por IA), compartilhado entre instâncias. */
export const tentativas = pgTable(
  "tentativas",
  {
    chave: text("chave").primaryKey(),
    n: integer("n").notNull(),
    ate: timestamp("ate", { withTimezone: true }).notNull(),
  },
  (t) => [index("tentativas_ate_idx").on(t.ate)],
);

/** Exclusões já sincronizadas, para os outros aparelhos saberem o que apagar. */
export const exclusoes = pgTable(
  "exclusoes",
  {
    userId: owned.userId,
    colecao: text("colecao", {
      enum: [
        "lancamentos",
        "categorias",
        "contas",
        "regras",
        "importacoes",
        "orcamentos",
        "metas",
        "conexoes",
        "investimentos",
        "agentes",
        "avisos",
      ],
    }).notNull(),
    id: text("id").notNull(),
    rev: rev(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.colecao, t.id] }),
    index("exclusoes_user_rev_idx").on(t.userId, t.rev),
  ],
);

/** Links enviados por e-mail (verificação e redefinição de senha). Guarda só o sha256. */
export const tokensEmail = pgTable(
  "tokens_email",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tipo: text("tipo", { enum: ["verificar", "redefinir"] }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usadoEm: timestamp("usado_em", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("tokens_email_user_idx").on(t.userId)],
);

/** Registro de aceites (LGPD): um por documento e versão. */
export const consentimentos = pgTable(
  "consentimentos",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * "assistente" = autorização para o chat de IA ler os lançamentos;
     * "importacao_ia" = para a IA categorizar e ler PDFs na importação. Revogáveis.
     */
    documento: text("documento", {
      enum: ["termos", "privacidade", "assistente", "importacao_ia"],
    }).notNull(),
    versao: text("versao").notNull(),
    aceitoEm: timestamp("aceito_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.documento, t.versao] })],
);

/** Plano do usuário. Sem linha = Grátis. */
export const assinaturas = pgTable("assinaturas", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  plano: text("plano", { enum: ["gratis", "pro", "premium"] })
    .notNull()
    .default("gratis"),
  status: text("status", { enum: ["ativa", "teste", "cancelada", "atrasada"] })
    .notNull()
    .default("ativa"),
  /** Fim do período pago ou do teste; null = sem prazo. */
  validoAte: timestamp("valido_ate", { withTimezone: true }),
  provedor: text("provedor"),
  provedorId: text("provedor_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Uso dos recursos limitados por plano, por período ("2026-12" ou "2026-12-10"). */
export const uso = pgTable(
  "uso",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recurso: text("recurso").notNull(),
    periodo: text("periodo").notNull(),
    n: integer("n").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.recurso, t.periodo] })],
);

/** Conexões com bancos via Open Finance (um item da Pluggy cada). Mantidas só pelo servidor. */
export const conexoes = pgTable(
  "conexoes",
  {
    ...owned,
    provedor: text("provedor", { enum: ["pluggy"] })
      .notNull()
      .default("pluggy"),
    conector: text("conector").notNull(),
    conectorId: integer("conector_id"),
    imagem: text("imagem"),
    cor: text("cor"),
    /** Status do item no provedor (UPDATED, UPDATING, LOGIN_ERROR, OUTDATED, WAITING_USER_INPUT…). */
    status: text("status").notNull(),
    execucao: text("execucao"),
    erro: text("erro"),
    consentimentoAte: timestamp("consentimento_ate", { withTimezone: true }),
    sincronizadaEm: timestamp("sincronizada_em", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    // O webhook chega só com o id do item: encontra o dono por ele.
    uniqueIndex("conexoes_id_idx").on(t.id),
  ],
);

/** Investimentos trazidos pelas conexões (posição atual). */
export const investimentos = pgTable(
  "investimentos",
  {
    ...owned,
    conexaoId: text("conexao_id").notNull(),
    nome: text("nome").notNull(),
    tipo: text("tipo").notNull(),
    subtipo: text("subtipo"),
    saldo: dinheiro("saldo").notNull(),
    instituicao: text("instituicao"),
    vencimento: date("vencimento"),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

/** Conversas com o assistente de IA. Ficam só no servidor (não entram no sync). */
export const conversas = pgTable(
  "conversas",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: uuid("id").notNull().defaultRandom(),
    titulo: text("titulo").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("conversas_user_updated_idx").on(t.userId, t.updatedAt),
  ],
);

export const mensagensChat = pgTable(
  "mensagens_chat",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: uuid("id").notNull().defaultRandom(),
    conversaId: uuid("conversa_id").notNull(),
    papel: text("papel", { enum: ["user", "assistant"] }).notNull(),
    texto: text("texto").notNull(),
    /** Ferramentas consultadas para chegar à resposta (só para exibir). */
    ferramentas: jsonb("ferramentas").$type<string[]>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("mensagens_chat_conversa_idx").on(
      t.userId,
      t.conversaId,
      t.createdAt,
    ),
  ],
);

/**
 * Agentes: rotinas que o servidor roda sozinho (cron e depois de cada
 * sincronização com o banco) e que geram avisos. Configurados pelo usuário
 * pela API, gravados só pelo servidor (o limite do plano vale lá).
 */
export const agentes = pgTable(
  "agentes",
  {
    ...owned,
    tipo: text("tipo").notNull(),
    ativo: boolean("ativo").notNull().default(true),
    params: jsonb("params").$type<Record<string, number>>().notNull(),
    /** Também manda os avisos por e-mail. */
    email: boolean("email").notNull().default(false),
    ultimaExecucao: timestamp("ultima_execucao", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

/** Avisos gerados pelos agentes. `chave` impede repetir o mesmo aviso. */
export const avisos = pgTable(
  "avisos",
  {
    ...owned,
    agenteId: text("agente_id"),
    tipo: text("tipo").notNull(),
    chave: text("chave").notNull(),
    titulo: text("titulo").notNull(),
    texto: text("texto").notNull(),
    href: text("href"),
    lido: boolean("lido").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    uniqueIndex("avisos_user_chave_idx").on(t.userId, t.chave),
  ],
);
