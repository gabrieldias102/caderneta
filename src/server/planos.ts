import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { assinaturas, uso } from "@/db/schema";
import { PLANOS, type Limites, type Plano } from "@/lib/planos";
import { toISO } from "@/lib/format";

/** Plano em vigor: sem assinatura, cancelada ou vencida = Grátis. */
export async function planoDe(userId: string): Promise<Plano> {
  const [a] = await db
    .select()
    .from(assinaturas)
    .where(eq(assinaturas.userId, userId))
    .limit(1);
  if (!a || a.status === "cancelada") return PLANOS.gratis;
  if (a.validoAte && a.validoAte.getTime() < Date.now()) return PLANOS.gratis;
  return PLANOS[a.plano];
}

type RecursoPeriodico = "mensagensMes" | "resumosDia" | "iaImportacaoDia";

const periodoDe = (recurso: RecursoPeriodico, agora = new Date()) => {
  const dia = toISO(agora);
  return recurso.endsWith("Dia") ? dia : dia.slice(0, 7);
};

/**
 * Consome uma unidade de um recurso limitado pelo plano. Devolve false (sem
 * consumir) quando o limite do período já foi atingido. Atômico: duas
 * requisições ao mesmo tempo não passam do limite.
 */
export async function consumir(
  userId: string,
  recurso: RecursoPeriodico,
): Promise<{ ok: boolean; limite: number; plano: Plano }> {
  const plano = await planoDe(userId);
  const limite = plano.limites[recurso as keyof Limites];
  if (limite === Infinity) return { ok: true, limite, plano };
  const periodo = periodoDe(recurso);
  const rows = await db
    .insert(uso)
    .values({ userId, recurso, periodo, n: 1 })
    .onConflictDoUpdate({
      target: [uso.userId, uso.recurso, uso.periodo],
      set: { n: sql`${uso.n} + 1` },
      setWhere: lt(uso.n, limite),
    })
    .returning({ n: uso.n });
  return { ok: rows.length > 0 && rows[0].n <= limite, limite, plano };
}

/** Quanto do recurso já foi usado no período atual. */
export async function usado(userId: string, recurso: RecursoPeriodico) {
  const [r] = await db
    .select({ n: uso.n })
    .from(uso)
    .where(
      and(
        eq(uso.userId, userId),
        eq(uso.recurso, recurso),
        eq(uso.periodo, periodoDe(recurso)),
      ),
    )
    .limit(1);
  return r?.n ?? 0;
}
