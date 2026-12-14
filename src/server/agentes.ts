import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as t from "@/db/schema";
import {
  ehTipoAgente,
  paramsValidos,
  type TipoAgenteId,
} from "@/lib/agentes/catalogo";
import {
  avaliar,
  numerosSemana,
  textoSemana,
  type AvisoCandidato,
  type NumerosSemana,
} from "@/lib/agentes/regras";
import { fmtD } from "@/lib/format";
import { dataLocal } from "@/lib/openfinance";
import type { DataState } from "@/lib/types";
import { carregarEstado, proximaRev } from "./dados";
import { enviarEmail, modeloLista } from "./email";
import { planoDe } from "./planos";

export type Motivo = "diario" | "sincronizacao" | "manual";

/** Agentes que olham dados que só mudam com o tempo: não rodam após sincronizar. */
const SO_DIARIO = new Set<TipoAgenteId>([
  "fatura",
  "assinaturas",
  "resumo_semanal",
]);

export const hojeLocal = () => dataLocal(new Date().toISOString());

/* ── Configuração ────────────────────────────────────────────────────────── */

type Linha = typeof t.agentes.$inferSelect;

async function ativosDe(userId: string) {
  return db
    .select({ id: t.agentes.id })
    .from(t.agentes)
    .where(and(eq(t.agentes.userId, userId), eq(t.agentes.ativo, true)));
}

/** Erro de regra de negócio, com a mensagem para a pessoa. */
export class ErroAgente extends Error {
  constructor(
    msg: string,
    readonly status: number,
  ) {
    super(msg);
  }
}

async function cabeNoPlano(userId: string, alemDe?: string) {
  const [plano, ativos] = await Promise.all([
    planoDe(userId),
    ativosDe(userId),
  ]);
  const outros = ativos.filter((a) => a.id !== alemDe).length;
  if (outros >= plano.limites.agentes)
    throw new ErroAgente(
      plano.limites.agentes === 1
        ? `O plano ${plano.nome} permite 1 agente ativo. Desative o outro ou mude de plano.`
        : `O plano ${plano.nome} permite ${plano.limites.agentes} agentes ativos.`,
      403,
    );
}

/** Cria (ou reativa) o agente de um tipo. Um por tipo: o id é o próprio tipo. */
export async function criarAgente(
  userId: string,
  d: { tipo: string; params?: Record<string, number>; email?: boolean },
) {
  if (!ehTipoAgente(d.tipo))
    throw new ErroAgente("Tipo de agente desconhecido", 400);
  await cabeNoPlano(userId, d.tipo);
  const params = paramsValidos(d.tipo, d.params);
  await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    const campos = { rev, ativo: true, params, email: d.email ?? false };
    await tx
      .insert(t.agentes)
      .values({ userId, id: d.tipo, tipo: d.tipo, ...campos })
      .onConflictDoUpdate({
        target: [t.agentes.userId, t.agentes.id],
        set: campos,
      });
  });
  return d.tipo;
}

export async function alterarAgente(
  userId: string,
  d: {
    id: string;
    ativo?: boolean;
    params?: Record<string, number>;
    email?: boolean;
  },
) {
  const [a] = await db
    .select()
    .from(t.agentes)
    .where(and(eq(t.agentes.userId, userId), eq(t.agentes.id, d.id)))
    .limit(1);
  if (!a || !ehTipoAgente(a.tipo))
    throw new ErroAgente("Agente não encontrado", 404);
  if (d.ativo && !a.ativo) await cabeNoPlano(userId, a.id);
  await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    await tx
      .update(t.agentes)
      .set({
        rev,
        ...(d.ativo != null && { ativo: d.ativo }),
        ...(d.email != null && { email: d.email }),
        ...(d.params && {
          params: paramsValidos(a.tipo as TipoAgenteId, d.params),
        }),
      })
      .where(and(eq(t.agentes.userId, userId), eq(t.agentes.id, d.id)));
  });
}

export async function removerAgente(userId: string, id: string) {
  await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    const r = await tx
      .delete(t.agentes)
      .where(and(eq(t.agentes.userId, userId), eq(t.agentes.id, id)))
      .returning({ id: t.agentes.id });
    if (!r.length) throw new ErroAgente("Agente não encontrado", 404);
    await tx
      .insert(t.exclusoes)
      .values({ userId, colecao: "agentes", id, rev })
      .onConflictDoUpdate({
        target: [t.exclusoes.userId, t.exclusoes.colecao, t.exclusoes.id],
        set: { rev },
      });
  });
}

export async function marcarLidos(
  userId: string,
  quais: { ids: string[] } | { todos: true },
) {
  await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    await tx
      .update(t.avisos)
      .set({ lido: true, rev })
      .where(
        and(
          eq(t.avisos.userId, userId),
          eq(t.avisos.lido, false),
          "ids" in quais ? inArray(t.avisos.id, quais.ids) : undefined,
        ),
      );
  });
}

/* ── Execução ────────────────────────────────────────────────────────────── */

/**
 * Roda os agentes ativos de uma pessoa e grava os avisos novos. Com o plano
 * reduzido, só os mais antigos dentro do limite rodam. Devolve quantos avisos
 * novos surgiram.
 */
export async function executarAgentes(
  userId: string,
  motivo: Motivo,
  opcoes: { so?: string; hoje?: string } = {},
): Promise<number> {
  const hoje = opcoes.hoje ?? hojeLocal();
  const [user] = await db
    .select()
    .from(t.users)
    .where(eq(t.users.id, userId))
    .limit(1);
  if (!user) return 0;
  const [plano, todos] = await Promise.all([
    planoDe(userId),
    db
      .select()
      .from(t.agentes)
      .where(and(eq(t.agentes.userId, userId), eq(t.agentes.ativo, true)))
      .orderBy(asc(t.agentes.createdAt)),
  ]);
  const ativos = todos
    .slice(0, plano.limites.agentes)
    .filter(
      (a) =>
        ehTipoAgente(a.tipo) &&
        (!opcoes.so || a.id === opcoes.so) &&
        !(motivo === "sincronizacao" && SO_DIARIO.has(a.tipo)),
    );
  if (!ativos.length) return 0;

  const estado = await carregarEstado(user);
  const porAgente: { agente: Linha; avisos: AvisoCandidato[] }[] = [];
  for (const a of ativos) {
    try {
      porAgente.push({ agente: a, avisos: await candidatos(a, estado, hoje) });
    } catch (e) {
      console.error("agente falhou", a.tipo, userId, e);
    }
  }

  // Grava tudo numa revisão; avisos com chave já usada são ignorados.
  const novos = await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    const out: { agente: Linha; aviso: AvisoCandidato }[] = [];
    for (const { agente, avisos } of porAgente) {
      if (avisos.length) {
        const gravados = await tx
          .insert(t.avisos)
          .values(
            avisos.map((v) => ({
              userId,
              id: randomUUID(),
              rev,
              agenteId: agente.id,
              tipo: agente.tipo,
              ...v,
            })),
          )
          .onConflictDoNothing({ target: [t.avisos.userId, t.avisos.chave] })
          .returning({ chave: t.avisos.chave });
        const ok = new Set(gravados.map((g) => g.chave));
        for (const v of avisos)
          if (ok.has(v.chave)) out.push({ agente, aviso: v });
      }
      await tx
        .update(t.agentes)
        .set({ rev, ultimaExecucao: new Date() })
        .where(and(eq(t.agentes.userId, userId), eq(t.agentes.id, agente.id)));
    }
    return out;
  });

  const porEmail = novos.filter((n) => n.agente.email).map((n) => n.aviso);
  if (porEmail.length && user.emailVerificadoEm)
    await avisarPorEmail(user, porEmail).catch((e) =>
      console.error("e-mail dos agentes falhou", userId, e),
    );
  return novos.length;
}

async function candidatos(
  a: Linha,
  s: DataState,
  hoje: string,
): Promise<AvisoCandidato[]> {
  const tipo = a.tipo as TipoAgenteId;
  const params = paramsValidos(tipo, a.params);
  if (tipo !== "resumo_semanal") return avaliar(tipo, params, s, hoje);

  const n = numerosSemana(s, hoje);
  if (!n) return [];
  const chave = `resumo:${n.de}`;
  // Já feito esta semana: não gasta outra chamada à IA.
  const [ja] = await db
    .select({ id: t.avisos.id })
    .from(t.avisos)
    .where(and(eq(t.avisos.userId, a.userId), eq(t.avisos.chave, chave)))
    .limit(1);
  if (ja) return [];
  return [
    {
      chave,
      titulo: `Sua semana de ${fmtD(n.de)} a ${fmtD(n.ate)}`,
      texto: (await textoComIA(n)) ?? textoSemana(n),
      href: "/relatorios",
    },
  ];
}

/* ── Resumo semanal com IA ───────────────────────────────────────────────── */

const SISTEMA_SEMANA = `Você escreve o resumo semanal de um app brasileiro de finanças pessoais.
Português do Brasil, linguagem simples, tratando a pessoa por "você".
Um parágrafo, sem listas nem títulos, com no máximo 60 palavras.
Valores em reais arredondados (ex.: R$ 1.250). Compare com a média das semanas anteriores, cite a maior categoria e, se fizer sentido, um ponto de atenção concreto.
Use somente os números fornecidos — não invente valores. Não recomende investimentos.`;

const brl0 = (v: number) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });

/** Só agregados vão para a IA (como no resumo do mês): nada de descrições de lançamentos. */
async function textoComIA(n: NumerosSemana): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return null;
  const fatos = [
    `Semana de ${fmtD(n.de)} a ${fmtD(n.ate)}.`,
    `Receitas ${brl0(n.receitas)}, despesas ${brl0(n.despesas)}.`,
    n.mediaAnterior != null
      ? `Média de despesas das 4 semanas anteriores: ${brl0(n.mediaAnterior)}.`
      : "Não há histórico suficiente para comparar com semanas anteriores: não compare.",
    "Maiores categorias:",
    ...n.categorias.map((c) => `- ${c.nome}: ${brl0(c.valor)}`),
  ].join("\n");
  try {
    // Mesmo caso do resumo do mês: Haiku, sem fallback no servidor (recusa vira null).
    const msg = await new Anthropic().messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: SISTEMA_SEMANA,
      messages: [{ role: "user", content: fatos }],
    });
    if (msg.stop_reason === "refusal") return null;
    const texto = msg.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
    return texto || null;
  } catch (e) {
    console.warn("resumo semanal sem IA", String(e));
    return null;
  }
}

/* ── E-mail ──────────────────────────────────────────────────────────────── */

async function avisarPorEmail(
  user: { nome: string; email: string },
  avisos: AvisoCandidato[],
) {
  const base =
    process.env.APP_URL?.replace(/\/+$/, "") ??
    (process.env.NODE_ENV === "production" ? null : "http://localhost:3000");
  if (!base) return;
  const { texto, html } = modeloLista({
    nome: user.nome.split(" ")[0],
    intro:
      avisos.length === 1
        ? "Um dos seus agentes encontrou algo:"
        : `Seus agentes encontraram ${avisos.length} coisas:`,
    itens: avisos.slice(0, 10),
    botao: "Abrir a Caderneta",
    link: `${base}/agentes`,
    rodape:
      "Você recebe este e-mail porque ligou o aviso por e-mail num agente. Para parar, desligue em Agentes.",
  });
  await enviarEmail({
    para: user.email,
    assunto:
      avisos.length === 1
        ? avisos[0].titulo
        : `${avisos.length} avisos da Caderneta`,
    texto,
    html,
  });
}
