import { NextResponse } from "next/server";
import { marcarLidos } from "@/server/agentes";
import { autenticado, lerJson } from "@/server/http";
import { lerAvisosSchema } from "@/server/validacao";

/** Marca avisos como lidos: `{ ids }` ou `{ todos: true }`. */
export const PATCH = autenticado(async (req, user) => {
  const body = await lerJson(req, lerAvisosSchema);
  if (!body.ok) return body.res;
  await marcarLidos(user.id, body.data);
  return NextResponse.json({ ok: true });
});
