import { asc, isNull, lt, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { conexoes } from "@/db/schema";
import { sincronizarConexao } from "@/server/openfinance";
import { pluggyConfigurada } from "@/server/pluggy";

export const maxDuration = 300;

/**
 * Rede de segurança do webhook: uma vez por dia (vercel.json), importa as
 * conexões que não sincronizam há mais de 20 h. A Vercel manda
 * `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`)
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  if (!pluggyConfigurada()) return NextResponse.json({ ok: true, total: 0 });

  const limite = new Date(Date.now() - 20 * 3600_000);
  const fila = await db
    .select({ userId: conexoes.userId, id: conexoes.id })
    .from(conexoes)
    .where(
      or(isNull(conexoes.sincronizadaEm), lt(conexoes.sincronizadaEm, limite)),
    )
    .orderBy(asc(conexoes.sincronizadaEm))
    .limit(50);

  const inicio = Date.now();
  let ok = 0,
    falhas = 0;
  for (const c of fila) {
    if (Date.now() - inicio > 240_000) break; // deixa folga antes do maxDuration
    try {
      await sincronizarConexao(c.userId, c.id);
      ok++;
    } catch (e) {
      falhas++;
      console.error("cron: sincronização falhou", c.id, e);
    }
  }
  return NextResponse.json({
    ok: true,
    total: fila.length,
    sincronizadas: ok,
    falhas,
  });
}
