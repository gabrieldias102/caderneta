import { NextResponse } from "next/server";
import { alteracoesDesde, aplicarSync } from "@/server/dados";
import { autenticado, erro, lerJson } from "@/server/http";
import { syncSchema } from "@/server/validacao";

/** O que mudou no servidor desde a revisão `?desde=N` (outros aparelhos, importações automáticas). */
export const GET = autenticado(async (req, user) => {
  const desde = Number(new URL(req.url).searchParams.get("desde") ?? "0");
  if (!Number.isSafeInteger(desde) || desde < 0)
    return erro("Parâmetro desde inválido", 400);
  return NextResponse.json(await alteracoesDesde(user, desde), {
    headers: { "Cache-Control": "no-store" },
  });
});

export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, syncSchema);
  if (!body.ok) return body.res;
  try {
    const rev = await aplicarSync(user.id, body.data);
    return NextResponse.json({ ok: true, rev });
  } catch (e) {
    console.error("sync falhou", e);
    return erro("Não foi possível salvar", 500);
  }
});
