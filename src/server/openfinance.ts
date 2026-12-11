import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import * as t from "@/db/schema";
import { addDays, fmtD, toISO } from "@/lib/format";
import { acharDuplicata, montarRevisao } from "@/lib/import/pipeline";
import {
  bancoDoConector,
  categoriaDaPluggy,
  contaParaVincular,
  dataLocal,
  inverterSinalCartao,
} from "@/lib/openfinance";
import type { Conta, Lancamento } from "@/lib/types";
import { carregarEstado, proximaRev, type Tx } from "./dados";
import {
  buscarItem,
  listarContas,
  listarInvestimentos,
  listarTransacoes,
  type PluggyConta,
  type PluggyInvestimento,
  type PluggyItem,
  type PluggyTransacao,
} from "./pluggy";
import { executarAgentes } from "./agentes";

/** Na primeira sincronização, até 12 meses (o máximo do Open Finance). */
const HISTORICO_DIAS = 365;
/** Nas seguintes, volta este tanto para pegar lançamentos pendentes que mudaram. */
const REVER_DIAS = 30;

export interface Resultado {
  /** false = o banco ainda está processando; os dados chegam depois. */
  pronto: boolean;
  novos: number;
  atualizados: number;
  vinculados: number;
  removidos: number;
}

const pronto = (i: PluggyItem) =>
  i.status === "UPDATED" ||
  i.executionStatus === "SUCCESS" ||
  i.executionStatus === "PARTIAL_SUCCESS";

/** Campos da conexão que vêm do item. */
const camposConexao = (i: PluggyItem) => ({
  conector: i.connector.name,
  conectorId: i.connector.id,
  imagem: i.connector.imageUrl ?? null,
  cor: i.connector.primaryColor
    ? `#${i.connector.primaryColor.replace(/^#/, "")}`
    : null,
  status: i.status,
  execucao: i.executionStatus ?? null,
  erro: i.error?.message ?? null,
  consentimentoAte: i.consentExpiresAt ? new Date(i.consentExpiresAt) : null,
});

/** Grava (ou atualiza) a conexão de um item que já pertence ao usuário. */
export async function registrarConexao(userId: string, item: PluggyItem) {
  await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    await tx
      .insert(t.conexoes)
      .values({ userId, id: item.id, rev, ...camposConexao(item) })
      .onConflictDoUpdate({
        target: [t.conexoes.userId, t.conexoes.id],
        set: { rev, ...camposConexao(item) },
      });
    await tx
      .delete(t.exclusoes)
      .where(
        and(
          eq(t.exclusoes.userId, userId),
          eq(t.exclusoes.colecao, "conexoes"),
          eq(t.exclusoes.id, item.id),
        ),
      );
  });
}

/**
 * Busca no provedor o estado do item e, se estiver pronto, traz contas,
 * lançamentos e investimentos. Idempotente: pode rodar a qualquer momento
 * (webhook, cron, botão "Atualizar").
 */
/**
 * Importa o que mudou na conexão e, se veio algo novo, roda os agentes da
 * pessoa (orçamento, gasto fora do padrão, saldo) para avisar na hora.
 */
export async function sincronizarConexao(
  userId: string,
  itemId: string,
): Promise<Resultado> {
  const r = await importarConexao(userId, itemId);
  if (r.novos || r.atualizados)
    await executarAgentes(userId, "sincronizacao").catch((e) =>
      console.error("agentes após sincronizar falharam", userId, e),
    );
  return r;
}

async function importarConexao(
  userId: string,
  itemId: string,
): Promise<Resultado> {
  const vazio = { novos: 0, atualizados: 0, vinculados: 0, removidos: 0 };
  const [con] = await db
    .select()
    .from(t.conexoes)
    .where(and(eq(t.conexoes.userId, userId), eq(t.conexoes.id, itemId)));
  if (!con) throw new Error("conexão não encontrada");

  const item = await buscarItem(itemId);
  if (!pronto(item)) {
    await registrarConexao(userId, item);
    return { pronto: false, ...vazio };
  }

  // Rede antes da transação: a transação trava as gravações do usuário.
  const desde = con.sincronizadaEm
    ? addDays(toISO(con.sincronizadaEm), -REVER_DIAS)
    : addDays(toISO(new Date()), -HISTORICO_DIAS);
  const contas = await listarContas(itemId);
  const transacoes = new Map<string, PluggyTransacao[]>();
  for (const c of contas)
    transacoes.set(c.id, await listarTransacoes(c.id, desde));
  const investimentos = await listarInvestimentos(itemId).catch((e) => {
    // Nem todo banco/produto tem investimentos: não impede o resto.
    console.warn("investimentos indisponíveis", itemId, String(e));
    return [] as PluggyInvestimento[];
  });

  return db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    const r = await gravar(tx, {
      userId,
      rev,
      item,
      contas,
      transacoes,
      investimentos,
      desde,
    });
    await tx
      .insert(t.conexoes)
      .values({
        userId,
        id: itemId,
        rev,
        ...camposConexao(item),
        sincronizadaEm: new Date(),
      })
      .onConflictDoUpdate({
        target: [t.conexoes.userId, t.conexoes.id],
        set: { rev, ...camposConexao(item), sincronizadaEm: new Date() },
      });
    return { pronto: true, ...r };
  });
}

async function gravar(
  tx: Tx,
  o: {
    userId: string;
    rev: number;
    item: PluggyItem;
    contas: PluggyConta[];
    transacoes: Map<string, PluggyTransacao[]>;
    investimentos: PluggyInvestimento[];
    desde: string;
  },
) {
  const { userId, rev, item } = o;
  const conector = item.connector.name;
  // Estado lido já com a trava: nada muda por baixo até o commit.
  const estado = await carregarEstadoTx(tx, userId);
  const hoje = toISO(new Date());
  const out = { novos: 0, atualizados: 0, vinculados: 0, removidos: 0 };
  const lancamentos = [...estado.lancamentos];
  const porExterno = new Map(
    lancamentos.filter((l) => l.externalId).map((l) => [l.externalId!, l]),
  );
  let ordem = estado.contas.length;

  // Contas correntes antes dos cartões: o pagamento da fatura na conta ajuda a reconhecer o do cartão.
  const ordenadas = [...o.contas].sort((a, b) =>
    a.type === b.type ? 0 : a.type === "BANK" ? -1 : 1,
  );

  for (const pc of ordenadas) {
    const tipo: Conta["tipo"] = pc.type === "CREDIT" ? "cartao" : "conta";
    let conta =
      estado.contas.find((c) => c.externalId === pc.id) ??
      contaParaVincular(estado.contas, conector, tipo);
    const novaConta = !conta;
    const final = pc.number ? pc.number.replace(/\D/g, "").slice(-4) : "";
    const base: Conta = conta ?? {
      id: `of-${pc.id}`,
      nome: tipo === "cartao" ? `${conector} ${pc.name}`.trim() : conector,
      tipo,
      sub:
        tipo === "cartao"
          ? `Cartão${pc.creditData?.brand ? ` ${titulo(pc.creditData.brand)}` : ""}${final ? ` final ${final}` : ""}`
          : `${pc.marketingName ?? pc.name}${pc.number ? ` · ${pc.number}` : ""}`,
      banco: bancoDoConector(conector),
    };
    conta = {
      ...base,
      ultimoExtrato: `Atualizado ${fmtD(hoje)} via Open Finance`,
      ...(tipo === "conta"
        ? { saldo: pc.balance }
        : {
            limite: pc.creditData?.creditLimit ?? base.limite,
            faturaAtual: Math.abs(pc.balance),
            fechamento:
              pc.creditData?.balanceCloseDate?.slice(0, 10) ?? base.fechamento,
            vencimento:
              pc.creditData?.balanceDueDate?.slice(0, 10) ?? base.vencimento,
          }),
    };
    await tx
      .insert(t.contas)
      .values({
        userId,
        id: conta.id,
        rev,
        nome: conta.nome,
        tipo: conta.tipo,
        sub: conta.sub,
        banco: conta.banco ?? null,
        saldo: conta.saldo ?? null,
        ultimoExtrato: conta.ultimoExtrato ?? null,
        limite: conta.limite ?? null,
        faturaAtual: conta.faturaAtual ?? null,
        fechamento: conta.fechamento ?? null,
        vencimento: conta.vencimento ?? null,
        ordem: novaConta ? ordem++ : 0,
        conexaoId: item.id,
        externalId: pc.id,
      })
      .onConflictDoUpdate({
        target: [t.contas.userId, t.contas.id],
        // Nome, banco e ordem escolhidos pelo usuário ficam como estão.
        set: {
          rev,
          saldo: conta.saldo ?? null,
          ultimoExtrato: conta.ultimoExtrato ?? null,
          limite: conta.limite ?? null,
          faturaAtual: conta.faturaAtual ?? null,
          fechamento: conta.fechamento ?? null,
          vencimento: conta.vencimento ?? null,
          conexaoId: item.id,
          externalId: pc.id,
        },
      });
    if (novaConta) estado.contas.push(conta);
    else
      estado.contas = estado.contas.map((c) =>
        c.id === conta!.id ? { ...c, externalId: pc.id } : c,
      );

    /* Lançamentos */
    const txs = o.transacoes.get(pc.id) ?? [];
    const inverter = tipo === "cartao" && inverterSinalCartao(txs);
    const rows = txs.map((x) => ({
      data: dataLocal(x.date),
      descricaoOriginal: (x.descriptionRaw || x.description).trim(),
      valor: Math.round((inverter ? -x.amount : x.amount) * 100) / 100,
    }));
    const revisao = montarRevisao(rows, {
      contaId: conta.id,
      regras: estado.regras,
      lancamentos,
      contas: estado.contas,
    });
    const vistos = new Set<string>();
    const gravar: Lancamento[] = [];

    revisao.forEach((r, i) => {
      const x = txs[i];
      vistos.add(x.id);
      const existente = porExterno.get(x.id);
      if (existente) {
        // Valores do banco atualizam; categoria e descrição do usuário ficam.
        if (
          existente.valor !== r.valor ||
          existente.data !== r.data ||
          existente.descricaoOriginal !== r.descricaoOriginal
        ) {
          gravar.push({
            ...existente,
            valor: r.valor,
            data: r.data,
            descricaoOriginal: r.descricaoOriginal,
          });
          out.atualizados++;
        }
        return;
      }
      // Mesmo lançamento já importado por arquivo: passa a ser acompanhado pela conexão.
      const dup = acharDuplicata(
        {
          data: r.data,
          valor: r.valor,
          estabelecimento: r.estabelecimento,
          tipo: r.tipo,
        },
        conta!.id,
        lancamentos.filter((l) => !l.externalId),
      );
      if (dup) {
        const ligado = { ...dup, externalId: x.id };
        gravar.push(ligado);
        porExterno.set(x.id, ligado);
        const k = lancamentos.indexOf(dup);
        if (k >= 0) lancamentos[k] = ligado;
        out.vinculados++;
        return;
      }
      const parc = x.creditCardMetadata;
      const parcela =
        parc?.installmentNumber &&
        parc.totalInstallments &&
        parc.totalInstallments > 1
          ? { atual: parc.installmentNumber, total: parc.totalInstallments }
          : r.parcela;
      const confiante = r.porRegra || r.confianca >= 0.6;
      const categoriaId = r.tipo
        ? undefined
        : (confiante && r.categoriaId) ||
          (r.pix?.pessoaFisica
            ? undefined
            : categoriaDaPluggy(x.category, estado.categorias)) ||
          r.categoriaId ||
          undefined;
      const novo: Lancamento = {
        id: `of-${x.id}`,
        data: r.data,
        descricaoOriginal: r.descricaoOriginal,
        descricao:
          r.tipo === "fatura"
            ? "Pagamento da fatura"
            : r.pix
              ? `Pix ${r.valor < 0 ? "enviado" : "recebido"} · ${r.estabelecimento}`
              : r.estabelecimento,
        estabelecimento: r.tipo ? "" : r.estabelecimento,
        valor: r.valor,
        contaId: conta!.id,
        categoriaId,
        tipo: r.tipo,
        pix: r.pix,
        parcela,
        origem: "openfinance",
        externalId: x.id,
      };
      gravar.push(novo);
      lancamentos.push(novo);
      porExterno.set(x.id, novo);
      out.novos++;
    });

    for (let i = 0; i < gravar.length; i += 500)
      await tx
        .insert(t.lancamentos)
        .values(
          gravar.slice(i, i + 500).map((l) => linhaLancamento(userId, rev, l)),
        )
        .onConflictDoUpdate({
          target: [t.lancamentos.userId, t.lancamentos.id],
          set: {
            rev,
            data: sql.raw(`excluded."data"`),
            valor: sql.raw(`excluded."valor"`),
            descricaoOriginal: sql.raw(`excluded."descricao_original"`),
            externalId: sql.raw(`excluded."external_id"`),
          },
        });

    // Sumiu do banco dentro da janela consultada (pendente cancelado ou trocado): apaga.
    const sumiram = lancamentos.filter(
      (l) =>
        l.origem === "openfinance" &&
        l.contaId === conta!.id &&
        l.externalId &&
        l.data >= o.desde &&
        !vistos.has(l.externalId),
    );
    if (sumiram.length) {
      const ids = sumiram.map((l) => l.id);
      await tx
        .delete(t.lancamentos)
        .where(
          and(eq(t.lancamentos.userId, userId), inArray(t.lancamentos.id, ids)),
        );
      await tx
        .insert(t.exclusoes)
        .values(
          ids.map((id) => ({
            userId,
            colecao: "lancamentos" as const,
            id,
            rev,
          })),
        )
        .onConflictDoUpdate({
          target: [t.exclusoes.userId, t.exclusoes.colecao, t.exclusoes.id],
          set: { rev },
        });
      out.removidos += ids.length;
    }
  }

  /* Investimentos: a posição atual substitui a anterior desta conexão. */
  const ativos = o.investimentos.filter(
    (i) => i.status !== "TOTAL_WITHDRAWAL" && i.balance > 0,
  );
  if (ativos.length)
    await tx
      .insert(t.investimentos)
      .values(
        ativos.map((i) => ({
          userId,
          id: i.id,
          rev,
          conexaoId: item.id,
          nome: i.name,
          tipo: i.type,
          subtipo: i.subtype ?? null,
          saldo: Math.round(i.balance * 100) / 100,
          instituicao: i.institution?.name ?? i.issuer ?? null,
          vencimento: i.dueDate?.slice(0, 10) ?? null,
          atualizadoEm: new Date(),
        })),
      )
      .onConflictDoUpdate({
        target: [t.investimentos.userId, t.investimentos.id],
        set: {
          rev,
          nome: sql.raw(`excluded."nome"`),
          saldo: sql.raw(`excluded."saldo"`),
          subtipo: sql.raw(`excluded."subtipo"`),
          instituicao: sql.raw(`excluded."instituicao"`),
          vencimento: sql.raw(`excluded."vencimento"`),
          atualizadoEm: sql.raw(`excluded."atualizado_em"`),
        },
      });
  const antigos = await tx
    .select({ id: t.investimentos.id })
    .from(t.investimentos)
    .where(
      and(
        eq(t.investimentos.userId, userId),
        eq(t.investimentos.conexaoId, item.id),
      ),
    );
  const fora = antigos
    .map((a) => a.id)
    .filter((id) => !ativos.some((i) => i.id === id));
  if (fora.length) await removerInvestimentos(tx, userId, rev, fora);

  return out;
}

async function removerInvestimentos(
  tx: Tx,
  userId: string,
  rev: number,
  ids: string[],
) {
  await tx
    .delete(t.investimentos)
    .where(
      and(eq(t.investimentos.userId, userId), inArray(t.investimentos.id, ids)),
    );
  await tx
    .insert(t.exclusoes)
    .values(
      ids.map((id) => ({ userId, colecao: "investimentos" as const, id, rev })),
    )
    .onConflictDoUpdate({
      target: [t.exclusoes.userId, t.exclusoes.colecao, t.exclusoes.id],
      set: { rev },
    });
}

/**
 * Remove a conexão: os lançamentos e contas já trazidos ficam (são do
 * usuário); os investimentos dela saem, porque deixariam de ser atualizados.
 */
export async function removerConexao(userId: string, itemId: string) {
  await db.transaction(async (tx) => {
    const rev = await proximaRev(tx, userId);
    await tx
      .delete(t.conexoes)
      .where(and(eq(t.conexoes.userId, userId), eq(t.conexoes.id, itemId)));
    await tx
      .insert(t.exclusoes)
      .values({ userId, colecao: "conexoes", id: itemId, rev })
      .onConflictDoUpdate({
        target: [t.exclusoes.userId, t.exclusoes.colecao, t.exclusoes.id],
        set: { rev },
      });
    const invs = await tx
      .select({ id: t.investimentos.id })
      .from(t.investimentos)
      .where(
        and(
          eq(t.investimentos.userId, userId),
          eq(t.investimentos.conexaoId, itemId),
        ),
      );
    if (invs.length)
      await removerInvestimentos(
        tx,
        userId,
        rev,
        invs.map((i) => i.id),
      );
    // As contas deixam de dizer que são atualizadas automaticamente.
    await tx
      .update(t.contas)
      .set({ conexaoId: null, rev })
      .where(and(eq(t.contas.userId, userId), eq(t.contas.conexaoId, itemId)));
  });
}

/* ── Auxiliares ──────────────────────────────────────────────────────────── */

const titulo = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function linhaLancamento(userId: string, rev: number, l: Lancamento) {
  return {
    userId,
    id: l.id,
    rev,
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
    externalId: l.externalId ?? null,
  };
}

/** Contas, regras, categorias e lançamentos do usuário, lidos dentro da transação. */
async function carregarEstadoTx(tx: Tx, userId: string) {
  return carregarEstado({ id: userId, nome: "", email: "" }, tx);
}
