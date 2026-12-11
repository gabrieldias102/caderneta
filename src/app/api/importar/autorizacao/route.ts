import { NextResponse } from "next/server";
import { autenticado, lerJson } from "@/server/http";
import { autorizarImportacaoIA } from "@/server/importacao-ia";
import { autorizacaoSchema } from "@/server/validacao";

/** Liga ou desliga a IA na importação (categorizar e ler PDFs). */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, autorizacaoSchema);
  if (!body.ok) return body.res;
  await autorizarImportacaoIA(user.id, body.data.permitir);
  return NextResponse.json({ ok: true });
});
