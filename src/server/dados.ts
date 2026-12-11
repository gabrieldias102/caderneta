import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { db, type DB } from "@/db";
import * as t from "@/db/schema";
import { CATEGORIAS, seedState } from "@/lib/seed";
import type {
  Alteracoes,
  Colecao,
  Conexao,
  Conta,
  Investimento,
  Agente,
  Aviso,
  DataState,
  Grupo,
  Lancamento,
  Meta,
  Prefs,
} from "@/lib/types";
import { PLANOS } from "@/lib/planos";
import {
  VERSAO_ASSISTENTE,
  VERSAO_IMPORTACAO_IA,
  VERSOES_DOCUMENTOS,
} from "@/lib/documentos";
import type { syncSchema } from "./validacao";

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Leitor = DB | Tx;

export const PREFS_PADRAO: Prefs = {
  budget: true,
  thr: 80,
  fatura: true,
  pix: true,
  dup: true,
  weekly: false,
  tema: "sistema",
  paleta: "lavanda",
  confStyle: "medidor",
};

/* ── Linhas ⇄ modelo do app ─────────────────────────────────────────────── */

const semNulos = <T extends object>(o: T) =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== null && v !== undefined),
  ) as { [K in keyof T]: Exclude<T[K], null> };

function lancamentoRow(userId: string, l: Lancamento) {
  return {
    userId,
    id: l.id,
    data: l.data,
    descricaoOriginal: l.descricaoOriginal,
    descricao: l.descricao,
    estabelecimento: l.estabelecimento,
    valor: l.valor,
    contaId: l.contaId,
    categoriaId: l.categoriaId ?? null,
    tipo: l.tipo ?? null,
    pixPessoaFisica: l.pix ? l.pix.pessoaFisica : null,
    parcelaAtual: l.parcela?.atual ?? null,
    parcelaTotal: l.parcela?.total ?? null,
    compartilhado: !!l.compartilhado,
    importacaoId: l.importacaoId ?? null,
    origem: l.origem,
  };
}

function lancamentoDe(r: typeof t.lancamentos.$inferSelect): Lancamento {
  return semNulos({
    id: r.id,
    data: r.data,
    descricaoOriginal: r.descricaoOriginal,
    descricao: r.descricao,
    estabelecimento: r.estabelecimento,
    valor: r.valor,
    contaId: r.contaId,
    categoriaId: r.categoriaId,
    tipo: r.tipo,
    pix:
      r.pixPessoaFisica === null ? null : { pessoaFisica: r.pixPessoaFisica },
    parcela:
      r.parcelaAtual && r.parcelaTotal
        ? { atual: r.parcelaAtual, total: r.parcelaTotal }
        : null,
    compartilhado: r.compartilhado || null,
    importacaoId: r.importacaoId,
    origem: r.origem,
    externalId: r.externalId,
  }) as Lancamento;
}

export const conexaoDe = (c: typeof t.conexoes.$inferSelect): Conexao =>
  semNulos({
    id: c.id,
    conector: c.conector,
    imagem: c.imagem,
    cor: c.cor,
    status: c.status,
    execucao: c.execucao,
    erro: c.erro,
    consentimentoAte: c.consentimentoAte?.toISOString() ?? null,
    sincronizadaEm: c.sincronizadaEm?.toISOString() ?? null,
  }) as Conexao;

export const agenteDe = (a: typeof t.agentes.$inferSelect): Agente =>
  semNulos({
    id: a.id,
    tipo: a.tipo,
    ativo: a.ativo,
    params: a.params,
    email: a.email,
    ultimaExecucao: a.ultimaExecucao?.toISOString() ?? null,
  }) as Agente;

export const avisoDe = (a: typeof t.avisos.$inferSelect): Aviso =>
  semNulos({
    id: a.id,
    agenteId: a.agenteId,
    tipo: a.tipo,
    titulo: a.titulo,
    texto: a.texto,
    href: a.href,
    lido: a.lido,
    criadoEm: a.createdAt.toISOString(),
  }) as Aviso;

const investimentoDe = (i: typeof t.investimentos.$inferSelect): Investimento =>
  semNulos({
    id: i.id,
    conexaoId: i.conexaoId,
    nome: i.nome,
    tipo: i.tipo,
    subtipo: i.subtipo,
    saldo: i.saldo,
    instituicao: i.instituicao,
    vencimento: i.vencimento,
  }) as Investimento;

function contaRow(
  userId: string,
  c: Conta & { ordem?: number },
  ordem = c.ordem ?? 0,
) {
  return {
    userId,
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    sub: c.sub,
    banco: c.banco ?? null,
    saldo: c.saldo ?? null,
    ultimoExtrato: c.ultimoExtrato ?? null,
    limite: c.limite ?? null,
    faturaAtual: c.faturaAtual ?? null,
    fechamento: c.fechamento ?? null,
    vencimento: c.vencimento ?? null,
    ordem,
  };
}

/* ── Leitura ─────────────────────────────────────────────────────────────── */

const categoriaDe = (c: typeof t.categorias.$inferSelect) => ({
  id: c.id,
  nome: c.nome,
});
const contaDe = ({
  userId: _u,
  ordem: _o,
  rev: _r,
  ...c
}: typeof t.contas.$inferSelect) => semNulos(c) as Conta;
const regraDe = (r: typeof t.regras.$inferSelect) => ({
  id: r.id,
  estabelecimento: r.estabelecimento,
  categoriaId: r.categoriaId,
  origem: r.origem,
});
const metaDe = (m: typeof t.metas.$inferSelect): Meta => ({
  id: m.id,
  nome: m.nome,
  alvo: m.alvo,
  ...(m.prazo ? { prazo: m.prazo } : {}),
  ...(m.vinculoTipo && m.vinculoId
    ? { vinculo: { tipo: m.vinculoTipo, id: m.vinculoId } }
    : {}),
  aportes: m.aportes ?? [],
  criadaEm: m.criadaEm,
});
const metaRow = (userId: string, m: Meta) => ({
  userId,
  id: m.id,
  nome: m.nome,
  alvo: m.alvo,
  prazo: m.prazo ?? null,
  vinculoTipo: m.vinculo?.tipo ?? null,
  vinculoId: m.vinculo?.id ?? null,
  aportes: m.aportes,
  criadaEm: m.criadaEm,
});
const importacaoDe = (i: typeof t.importacoes.$inferSelect) => ({
  id: i.id,
  arquivo: i.arquivo,
  contaId: i.contaId,
  data: i.data,
  total: i.total,
  ignorados: i.ignorados,
});

/** Leituras consistentes entre si: tudo vem do mesmo instante do banco. */
const instantaneo = <T>(fn: (tx: Tx) => Promise<T>) =>
  db.transaction(fn, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });

/** Informações da conta que o app mostra, mas não sincroniza. */
async function infoConta(r: Leitor, userId: string) {
  const [[u], [a], aceites] = await Promise.all([
    r
      .select({ verificado: t.users.emailVerificadoEm })
      .from(t.users)
      .where(eq(t.users.id, userId)),
    r.select().from(t.assinaturas).where(eq(t.assinaturas.userId, userId)),
    r
      .select({
        documento: t.consentimentos.documento,
        versao: t.consentimentos.versao,
      })
      .from(t.consentimentos)
      .where(eq(t.consentimentos.userId, userId)),
  ]);
  const vigente =
    a &&
    a.status !== "cancelada" &&
    !(a.validoAte && a.validoAte.getTime() < Date.now());
  const plano = PLANOS[vigente ? a.plano : "gratis"];
  const pendentes = (
    Object.entries(VERSOES_DOCUMENTOS) as [
      keyof typeof VERSOES_DOCUMENTOS,
      string,
    ][]
  )
    .filter(
      ([doc, v]) => !aceites.some((x) => x.documento === doc && x.versao === v),
    )
    .map(([doc]) => doc);
  return {
    emailVerificado: !!u?.verificado,
    plano: { id: plano.id, nome: plano.nome },
    documentosPendentes: pendentes,
    assistente: aceites.some(
      (x) => x.documento === "assistente" && x.versao === VERSAO_ASSISTENTE,
    ),
    importacaoIA: aceites.some(
      (x) =>
        x.documento === "importacao_ia" && x.versao === VERSAO_IMPORTACAO_IA,
    ),
  };
}

/** Todos os dados do usuário. Com `dentroDe`, lê na transação dada (que já tem a trava). */
export async function carregarEstado(
  user: {
    id: string;
    nome: string;
    email: string;
  },
  dentroDe?: Tx,
): Promise<DataState & { rev: number }> {
  const u = user.id;
  const ler = <T>(fn: (tx: Tx) => Promise<T>) =>
    dentroDe ? fn(dentroDe) : instantaneo(fn);
  return ler(async (tx) => {
    const [perfil] = await tx
      .select()
      .from(t.perfis)
      .where(eq(t.perfis.userId, u));
    const [
      cats,
      contas,
      lancs,
      regras,
      orcs,
      imps,
      mts,
      conta,
      cons,
      invs,
      ags,
      avs,
    ] = await Promise.all([
      tx
        .select()
        .from(t.categorias)
        .where(eq(t.categorias.userId, u))
        .orderBy(asc(t.categorias.ordem)),
      tx
        .select()
        .from(t.contas)
        .where(eq(t.contas.userId, u))
        .orderBy(asc(t.contas.ordem)),
      tx
        .select()
        .from(t.lancamentos)
        .where(eq(t.lancamentos.userId, u))
        .orderBy(desc(t.lancamentos.data), desc(t.lancamentos.createdAt)),
      tx
        .select()
        .from(t.regras)
        .where(eq(t.regras.userId, u))
        .orderBy(asc(t.regras.createdAt)),
      tx.select().from(t.orcamentos).where(eq(t.orcamentos.userId, u)),
      tx
        .select()
        .from(t.importacoes)
        .where(eq(t.importacoes.userId, u))
        .orderBy(desc(t.importacoes.data), desc(t.importacoes.createdAt)),
      tx
        .select()
        .from(t.metas)
        .where(eq(t.metas.userId, u))
        .orderBy(asc(t.metas.criadaEm)),
      infoConta(tx, u),
      tx
        .select()
        .from(t.conexoes)
        .where(eq(t.conexoes.userId, u))
        .orderBy(asc(t.conexoes.conector)),
      tx
        .select()
        .from(t.investimentos)
        .where(eq(t.investimentos.userId, u))
        .orderBy(desc(t.investimentos.saldo)),
      tx
        .select()
        .from(t.agentes)
        .where(eq(t.agentes.userId, u))
        .orderBy(asc(t.agentes.createdAt)),
      tx
        .select()
        .from(t.avisos)
        .where(eq(t.avisos.userId, u))
        .orderBy(desc(t.avisos.createdAt))
        .limit(100),
    ]);
    return {
      version: 1,
      rev: perfil?.rev ?? 0,
      nome: user.nome,
      email: user.email,
      conta,
      categorias: cats.map(categoriaDe),
      contas: contas.map(contaDe),
      lancamentos: lancs.map(lancamentoDe),
      regras: regras.map(regraDe),
      orcamentos: Object.fromEntries(
        orcs.map((o) => [o.categoriaId, o.limite]),
      ),
      importacoes: imps.map(importacaoDe),
      metas: mts.map(metaDe),
      conexoes: cons.map(conexaoDe),
      investimentos: invs.map(investimentoDe),
      agentes: ags.map(agenteDe),
      avisos: avs.map(avisoDe),
      prefs: { ...PREFS_PADRAO, ...(perfil?.prefs ?? {}) },
      ...(perfil?.grupo ? { grupo: perfil.grupo as Grupo } : {}),
      ...(perfil?.resumoIA ? { resumoIA: perfil.resumoIA } : {}),
    };
  });
}

/**
 * O que mudou depois da revisão `desde`: linhas novas ou alteradas (inteiras)
 * e ids excluídos. Se os dados foram substituídos depois de `desde`
 * (dados de exemplo), devolve `reset` e o cliente recarrega tudo.
 */
export async function alteracoesDesde(
  user: { id: string; nome: string },
  desde: number,
): Promise<Alteracoes> {
  const u = user.id;
  return instantaneo(async (tx) => {
    const [perfil] = await tx
      .select()
      .from(t.perfis)
      .where(eq(t.perfis.userId, u));
    const rev = perfil?.rev ?? 0;
    if (perfil && desde < perfil.resetRev) return { rev, reset: true };
    if (desde >= rev) return { rev };

    const novo = <
      T extends
        | typeof t.lancamentos
        | typeof t.categorias
        | typeof t.contas
        | typeof t.regras
        | typeof t.importacoes
        | typeof t.orcamentos
        | typeof t.metas
        | typeof t.conexoes
        | typeof t.investimentos
        | typeof t.agentes
        | typeof t.avisos,
    >(
      table: T,
    ) => and(eq(table.userId, u), gt(table.rev, desde));
    const [
      cats,
      contas,
      lancs,
      regras,
      imps,
      orcs,
      mts,
      cons,
      invs,
      ags,
      avs,
      excl,
    ] = await Promise.all([
      tx.select().from(t.categorias).where(novo(t.categorias)),
      tx.select().from(t.contas).where(novo(t.contas)),
      tx.select().from(t.lancamentos).where(novo(t.lancamentos)),
      tx.select().from(t.regras).where(novo(t.regras)),
      tx.select().from(t.importacoes).where(novo(t.importacoes)),
      tx.select().from(t.orcamentos).where(novo(t.orcamentos)),
      tx.select().from(t.metas).where(novo(t.metas)),
      tx.select().from(t.conexoes).where(novo(t.conexoes)),
      tx.select().from(t.investimentos).where(novo(t.investimentos)),
      tx.select().from(t.agentes).where(novo(t.agentes)),
      tx.select().from(t.avisos).where(novo(t.avisos)),
      tx
        .select({ colecao: t.exclusoes.colecao, id: t.exclusoes.id })
        .from(t.exclusoes)
        .where(and(eq(t.exclusoes.userId, u), gt(t.exclusoes.rev, desde))),
    ]);

    const out: Alteracoes = { rev };
    if (cats.length)
      out.categorias = cats.map((c) => ({ ...categoriaDe(c), ordem: c.ordem }));
    if (contas.length)
      out.contas = contas.map((c) => ({ ...contaDe(c), ordem: c.ordem }));
    if (lancs.length) out.lancamentos = lancs.map(lancamentoDe);
    if (regras.length) out.regras = regras.map(regraDe);
    if (imps.length) out.importacoes = imps.map(importacaoDe);
    if (orcs.length)
      out.orcamentos = orcs.map((o) => ({
        categoriaId: o.categoriaId,
        limite: o.limite,
      }));
    if (mts.length) out.metas = mts.map(metaDe);
    if (cons.length) out.conexoes = cons.map(conexaoDe);
    if (invs.length) out.investimentos = invs.map(investimentoDe);
    if (ags.length) out.agentes = ags.map(agenteDe);
    if (avs.length) out.avisos = avs.map(avisoDe);
    if (excl.length) {
      const e: Partial<Record<Colecao, string[]>> = {};
      for (const x of excl) (e[x.colecao] ??= []).push(x.id);
      out.exclusoes = e;
    }
    if (perfil && perfil.perfilRev > desde)
      out.perfil = {
        nome: user.nome,
        prefs: { ...PREFS_PADRAO, ...perfil.prefs },
        grupo: (perfil.grupo as Grupo | null) ?? null,
        resumoIA: perfil.resumoIA ?? null,
      };
    return out;
  });
}

/** Garante a linha de perfil e reserva a próxima revisão do usuário. A linha fica travada até o fim da transação: as gravações de um mesmo usuário acontecem uma de cada vez. */
export async function proximaRev(tx: Tx, userId: string): Promise<number> {
  const [r] = await tx
    .insert(t.perfis)
    .values({ userId, prefs: PREFS_PADRAO, rev: 1 })
    .onConflictDoUpdate({
      target: t.perfis.userId,
      set: { rev: sql`${t.perfis.rev} + 1` },
    })
    .returning({ rev: t.perfis.rev });
  return r.rev;
}

/* ── Escrita ─────────────────────────────────────────────────────────────── */

type Sync = z.infer<typeof syncSchema>;

/** upsert em lote na chave (user_id, id): atualiza todas as colunas que não são chave. */
async function upsert<
  T extends
    | typeof t.lancamentos
    | typeof t.categorias
    | typeof t.contas
    | typeof t.regras
    | typeof t.importacoes
    | typeof t.metas,
>(tx: Tx, table: T, rows: T["$inferInsert"][]) {
  if (!rows.length) return;
  const colunas = table as unknown as Record<string, PgColumn>;
  const set = Object.fromEntries(
    Object.keys(rows[0])
      .filter((k) => k !== "userId" && k !== "id")
      .map((k) => [k, sql.raw(`excluded."${colunas[k].name}"`)]),
  );
  // Os tipos do Drizzle não se resolvem sobre uma união de tabelas; as linhas já vêm tipadas por T.
  const alvo = table as unknown as typeof t.regras;
  for (let i = 0; i < rows.length; i += 500) {
    await tx
      .insert(alvo)
      .values(rows.slice(i, i + 500) as (typeof t.regras.$inferInsert)[])
      .onConflictDoUpdate({ target: [alvo.userId, alvo.id], set });
  }
}

/** Grava um lote vindo do cliente. Devolve a revisão em que ele ficou. */
export async function aplicarSync(userId: string, p: Sync): Promise<number> {
  return db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);

    /** Marca os ids como excluídos (para os outros aparelhos) ou, ao recriar, tira a marca. */
    const marcar = async (
      colecao: Colecao,
      ids: string[],
      excluido: boolean,
    ) => {
      if (!ids.length) return;
      for (let i = 0; i < ids.length; i += 500) {
        const parte = ids.slice(i, i + 500);
        if (excluido)
          await tx
            .insert(t.exclusoes)
            .values(parte.map((id) => ({ userId, colecao, id, rev })))
            .onConflictDoUpdate({
              target: [t.exclusoes.userId, t.exclusoes.colecao, t.exclusoes.id],
              set: { rev },
            });
        else
          await tx
            .delete(t.exclusoes)
            .where(
              and(
                eq(t.exclusoes.userId, userId),
                eq(t.exclusoes.colecao, colecao),
                inArray(t.exclusoes.id, parte),
              ),
            );
      }
    };

    const del = async (
      colecao: Exclude<Colecao, "orcamentos">,
      ids?: string[],
    ) => {
      if (!ids?.length) return;
      const table = t[colecao];
      await tx
        .delete(table)
        .where(and(eq(table.userId, userId), inArray(table.id, ids)));
      await marcar(colecao, ids, true);
    };
    const gravar = async <
      T extends
        | typeof t.lancamentos
        | typeof t.categorias
        | typeof t.contas
        | typeof t.regras
        | typeof t.importacoes
        | typeof t.metas,
    >(
      colecao: Exclude<Colecao, "orcamentos">,
      table: T,
      rows: T["$inferInsert"][],
    ) => {
      await upsert(
        tx,
        table,
        rows.map((r) => ({ ...r, rev })),
      );
      await marcar(
        colecao,
        rows.map((r) => r.id),
        false,
      );
    };

    await gravar(
      "categorias",
      t.categorias,
      (p.categorias?.upsert ?? []).map((c) => ({
        userId,
        id: c.id,
        nome: c.nome,
        ordem: c.ordem ?? 0,
      })),
    );
    await del("categorias", p.categorias?.delete);

    await gravar(
      "contas",
      t.contas,
      (p.contas?.upsert ?? []).map((c) =>
        contaRow(userId, c as Conta & { ordem?: number }),
      ),
    );
    await del("contas", p.contas?.delete);

    await gravar(
      "lancamentos",
      t.lancamentos,
      (p.lancamentos?.upsert ?? []).map((l) =>
        lancamentoRow(userId, l as Lancamento),
      ),
    );
    await del("lancamentos", p.lancamentos?.delete);

    await gravar(
      "regras",
      t.regras,
      (p.regras?.upsert ?? []).map((r) => ({ userId, ...r })),
    );
    await del("regras", p.regras?.delete);

    await gravar(
      "importacoes",
      t.importacoes,
      (p.importacoes?.upsert ?? []).map((i) => ({ userId, ...i })),
    );
    await del("importacoes", p.importacoes?.delete);

    await gravar(
      "metas",
      t.metas,
      (p.metas?.upsert ?? []).map((m) => metaRow(userId, m as Meta)),
    );
    await del("metas", p.metas?.delete);

    const orc = p.orcamentos;
    if (orc?.upsert?.length) {
      await tx
        .insert(t.orcamentos)
        .values(orc.upsert.map((o) => ({ userId, ...o, rev })))
        .onConflictDoUpdate({
          target: [t.orcamentos.userId, t.orcamentos.categoriaId],
          set: { limite: sql.raw(`excluded."limite"`), rev },
        });
      await marcar(
        "orcamentos",
        orc.upsert.map((o) => o.categoriaId),
        false,
      );
    }
    if (orc?.delete?.length)
      await tx
        .delete(t.orcamentos)
        .where(
          and(
            eq(t.orcamentos.userId, userId),
            inArray(t.orcamentos.categoriaId, orc.delete),
          ),
        );
    if (orc?.delete?.length) await marcar("orcamentos", orc.delete, true);

    const pf = p.perfil;
    if (pf) {
      if (pf.nome)
        await tx
          .update(t.users)
          .set({ nome: pf.nome })
          .where(eq(t.users.id, userId));
      const patch: Partial<typeof t.perfis.$inferInsert> = {
        updatedAt: new Date(),
        perfilRev: rev,
      };
      if (pf.prefs) patch.prefs = pf.prefs;
      if (pf.grupo) patch.grupo = pf.grupo;
      if (pf.grupoRemovido) patch.grupo = null;
      if (pf.resumoIA) patch.resumoIA = pf.resumoIA;
      // A linha já existe: proximaRev a criou.
      await tx.update(t.perfis).set(patch).where(eq(t.perfis.userId, userId));
    }
    return rev;
  });
}

/* ── Dados iniciais ──────────────────────────────────────────────────────── */

/** Apaga tudo do usuário e grava o estado inicial (vazio ou de exemplo). */
export async function popularConta(userId: string, modo: "vazio" | "exemplo") {
  const s: DataState =
    modo === "exemplo"
      ? seedState()
      : {
          ...seedState(),
          categorias: CATEGORIAS,
          contas: [
            {
              id: "dinheiro",
              nome: "Dinheiro",
              tipo: "conta",
              sub: "Carteira · lançado à mão",
              saldo: 0,
            },
          ],
          lancamentos: [],
          regras: [],
          importacoes: [],
          orcamentos: {},
          metas: [],
          grupo: undefined,
        };
  await db.transaction(async (tx) => {
    // Quem sincronizou antes desta revisão precisa recarregar tudo.
    const rev = await proximaRev(tx, userId);
    for (const table of [
      t.lancamentos,
      t.regras,
      t.importacoes,
      t.orcamentos,
      t.metas,
      t.contas,
      t.categorias,
      t.exclusoes,
    ]) {
      await tx.delete(table).where(eq(table.userId, userId));
    }
    await tx
      .update(t.perfis)
      .set({
        grupo: s.grupo ?? null,
        resumoIA: null,
        resetRev: rev,
        perfilRev: rev,
        updatedAt: new Date(),
      })
      .where(eq(t.perfis.userId, userId));
    await tx.insert(t.categorias).values(
      s.categorias.map((c, i) => ({
        userId,
        id: c.id,
        nome: c.nome,
        ordem: i,
        rev,
      })),
    );
    await tx
      .insert(t.contas)
      .values(s.contas.map((c, i) => ({ ...contaRow(userId, c, i), rev })));
    if (s.lancamentos.length)
      await tx
        .insert(t.lancamentos)
        .values(
          s.lancamentos.map((l) => ({ ...lancamentoRow(userId, l), rev })),
        );
    if (s.regras.length)
      await tx
        .insert(t.regras)
        .values(s.regras.map((r) => ({ userId, ...r, rev })));
    if (s.importacoes.length)
      await tx
        .insert(t.importacoes)
        .values(s.importacoes.map((i) => ({ userId, ...i, rev })));
    if (s.metas.length)
      await tx
        .insert(t.metas)
        .values(s.metas.map((m) => ({ ...metaRow(userId, m), rev })));
    const orcs = Object.entries(s.orcamentos);
    if (orcs.length)
      await tx.insert(t.orcamentos).values(
        orcs.map(([categoriaId, limite]) => ({
          userId,
          categoriaId,
          limite,
          rev,
        })),
      );
  });
}
