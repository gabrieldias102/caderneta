import { eq, isNull, and } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { consumirToken } from "@/server/email";
import { erro, lerJson, mesmaOrigem } from "@/server/http";
import { tokenSchema } from "@/server/validacao";

/** Confirma o e-mail pelo token do link. Não exige sessão: o link pode abrir em outro aparelho. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return erro("Origem não permitida", 403);
  const body = await lerJson(req, tokenSchema);
  if (!body.ok) return body.res;
  const userId = await consumirToken(body.data.token, "verificar");
  if (!userId) return erro("Este link é inválido, já foi usado ou venceu", 400);
  await db
    .update(users)
    .set({ emailVerificadoEm: new Date() })
    .where(and(eq(users.id, userId), isNull(users.emailVerificadoEm)));
  return NextResponse.json({ ok: true });
}
