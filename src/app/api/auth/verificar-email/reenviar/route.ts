import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { permitirTentativa } from "@/server/auth";
import { enviarVerificacao } from "@/server/email";
import { autenticado, erro } from "@/server/http";

export const POST = autenticado(async (req, user) => {
  if (!(await permitirTentativa(`verificar:${user.id}`, 5, 60 * 60_000)))
    return erro("Muitos pedidos. Tente de novo mais tarde.", 429);
  const [u] = await db
    .select({ verificado: users.emailVerificadoEm })
    .from(users)
    .where(eq(users.id, user.id));
  if (u?.verificado) return NextResponse.json({ ok: true, jaVerificado: true });
  const enviado = await enviarVerificacao(req, user);
  if (!enviado && process.env.NODE_ENV === "production")
    return erro("Não foi possível enviar agora. Tente mais tarde.", 502);
  return NextResponse.json({ ok: true });
});
