import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { agentes } from "@/db/schema";
import { executarAgentes, hojeLocal } from "@/server/agentes";

export const maxDuration = 300;

/**
 * Uma vez por dia (vercel.json), roda os agentes de quem tem algum ativo.
 * Rodar duas vezes no mesmo dia não repete avisos (cada um tem uma chave).
 * A Vercel manda `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`)
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });

  const usuarios = await db
    .selectDistinct({ userId: agentes.userId })
    .from(agentes)
    .where(eq(agentes.ativo, true))
    .orderBy(asc(agentes.userId));

  const hoje = hojeLocal();
  const inicio = Date.now();
  let feitos = 0,
    avisos = 0,
    falhas = 0;
  for (const { userId } of usuarios) {
    if (Date.now() - inicio > 240_000) break; // folga antes do maxDuration
    try {
      avisos += await executarAgentes(userId, "diario", { hoje });
      feitos++;
    } catch (e) {
      falhas++;
      console.error("cron: agentes falharam", userId, e);
    }
  }
  return NextResponse.json({
    ok: true,
    usuarios: usuarios.length,
    feitos,
    avisos,
    falhas,
  });
}
