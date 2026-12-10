import { NextResponse } from "next/server";
import { registrarAceites } from "@/server/consentimentos";
import { autenticado, lerJson } from "@/server/http";
import { aceiteSchema } from "@/server/validacao";

/** Aceite da versão atual dos Termos e/ou da Política de Privacidade. */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, aceiteSchema);
  if (!body.ok) return body.res;
  await registrarAceites(user.id, body.data.documentos);
  return NextResponse.json({ ok: true });
});
