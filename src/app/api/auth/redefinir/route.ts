import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { createSession, hashPassword } from "@/server/auth";
import { consumirToken } from "@/server/email";
import { erro, lerJson, mesmaOrigem } from "@/server/http";
import { redefinirSchema } from "@/server/validacao";

/** Troca a senha com o token do e-mail, encerra as outras sessões e já entra. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return erro("Origem não permitida", 403);
  const body = await lerJson(req, redefinirSchema);
  if (!body.ok) return body.res;
  const userId = await consumirToken(body.data.token, "redefinir");
  if (!userId)
    return erro(
      "Este link é inválido, já foi usado ou venceu. Peça um novo.",
      400,
    );
  const passwordHash = await hashPassword(body.data.senha);
  await db.transaction(async (tx) => {
    // Quem recebeu o link provou que o e-mail é seu: conta como verificado.
    const [u] = await tx
      .select({ verificado: users.emailVerificadoEm })
      .from(users)
      .where(eq(users.id, userId));
    await tx
      .update(users)
      .set({
        passwordHash,
        emailVerificadoEm: u?.verificado ?? new Date(),
      })
      .where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  });
  await createSession(userId);
  return NextResponse.json({ ok: true });
}
