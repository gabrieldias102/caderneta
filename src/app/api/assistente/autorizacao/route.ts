import { NextResponse } from "next/server";
import { autorizarAssistente } from "@/server/assistente";
import { autenticado, lerJson } from "@/server/http";
import { autorizacaoSchema } from "@/server/validacao";

/** Dá ou revoga a autorização para o assistente de IA ler os lançamentos. */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, autorizacaoSchema);
  if (!body.ok) return body.res;
  await autorizarAssistente(user.id, body.data.permitir);
  return NextResponse.json({ ok: true, permitido: body.data.permitir });
});
