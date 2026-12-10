import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db } from "@/db";
import { conexoes } from "@/db/schema";
import { removerConexao, sincronizarConexao } from "@/server/openfinance";

export const maxDuration = 60;

const igual = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Assinatura opcional (X-Pluggy-Signature: t=…,v1=…), se o segredo estiver configurado. */
function assinaturaValida(req: Request, corpo: string) {
  const segredo = process.env.PLUGGY_WEBHOOK_SIGNING_SECRET;
  if (!segredo) return true;
  const cab = req.headers.get("x-pluggy-signature") ?? "";
  const partes = Object.fromEntries(
    cab.split(",").map((p) => p.trim().split("=") as [string, string]),
  );
  const ts = Number(partes.t);
  if (!partes.v1 || !ts || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const esperado = createHmac("sha256", segredo)
    .update(`${partes.t}.${corpo}`)
    .digest("hex");
  return igual(esperado, partes.v1);
}

/**
 * Avisos da Pluggy. O corpo só diz qual item mudou: os dados são sempre
 * buscados de novo na API com a nossa chave, nunca lidos do aviso.
 */
export async function POST(req: Request) {
  const segredo = process.env.PLUGGY_WEBHOOK_SECRET;
  const s = new URL(req.url).searchParams.get("s") ?? "";
  if (!segredo || !igual(s, segredo))
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  const corpo = await req.text();
  if (!assinaturaValida(req, corpo))
    return NextResponse.json({ erro: "assinatura inválida" }, { status: 401 });

  let ev: { event?: string; itemId?: string; clientId?: string };
  try {
    ev = JSON.parse(corpo);
  } catch {
    return NextResponse.json({ erro: "corpo inválido" }, { status: 400 });
  }
  if (ev.clientId && ev.clientId !== process.env.PLUGGY_CLIENT_ID)
    return NextResponse.json({ ok: true });
  if (!ev.itemId) return NextResponse.json({ ok: true });

  const [con] = await db
    .select({ userId: conexoes.userId })
    .from(conexoes)
    .where(eq(conexoes.id, ev.itemId));
  // Item que não conhecemos (ainda não registrado ou já removido): ignora.
  if (!con) return NextResponse.json({ ok: true });

  // Responde logo (a Pluggy espera até 10 s) e processa depois.
  after(async () => {
    try {
      if (ev.event === "item/deleted")
        await removerConexao(con.userId, ev.itemId!);
      else await sincronizarConexao(con.userId, ev.itemId!);
    } catch (e) {
      console.error("webhook pluggy falhou", ev.event, ev.itemId, e);
    }
  });
  return NextResponse.json({ ok: true });
}
