import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { permitirTentativa } from "@/server/auth";
import { enviarRedefinicao } from "@/server/email";
import { erro, lerJson, mesmaOrigem } from "@/server/http";
import { esqueciSchema } from "@/server/validacao";

/**
 * Pede o link de redefinição. A resposta é sempre a mesma, exista ou não a
 * conta, para não revelar quais e-mails estão cadastrados.
 */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return erro("Origem não permitida", 403);
  const body = await lerJson(req, esqueciSchema);
  if (!body.ok) return body.res;
  const { email } = body.data;
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (
    !(await permitirTentativa(`esqueci:${ip}`, 10, 60 * 60_000)) ||
    !(await permitirTentativa(`esqueci:${email}`, 3, 60 * 60_000))
  )
    return erro("Muitos pedidos. Tente de novo mais tarde.", 429);

  const [u] = await db
    .select({ id: users.id, nome: users.nome, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (u)
    await enviarRedefinicao(req, u).catch((e) =>
      console.error("redefinição não enviada", e),
    );
  return NextResponse.json({ ok: true });
}
