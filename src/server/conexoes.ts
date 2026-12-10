import "server-only";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { conexoes } from "@/db/schema";

/** Endereço do webhook, só quando o app tem um endereço público https. */
export function urlWebhook(): string | undefined {
  const base = process.env.APP_URL?.replace(/\/+$/, "");
  const segredo = process.env.PLUGGY_WEBHOOK_SECRET;
  if (!base?.startsWith("https://") || !segredo) return undefined;
  return `${base}/api/webhooks/pluggy?s=${encodeURIComponent(segredo)}`;
}

/** Sandbox da Pluggy no widget: fora de produção, ou com PLUGGY_SANDBOX=1. */
export const sandboxLiberado = () =>
  process.env.NODE_ENV !== "production" || process.env.PLUGGY_SANDBOX === "1";

export async function totalConexoes(userId: string) {
  const [r] = await db
    .select({ n: count() })
    .from(conexoes)
    .where(eq(conexoes.userId, userId));
  return r?.n ?? 0;
}

export async function conexaoDoUsuario(userId: string, itemId: string) {
  const [c] = await db
    .select()
    .from(conexoes)
    .where(and(eq(conexoes.userId, userId), eq(conexoes.id, itemId)));
  return c;
}

/** Espera o banco terminar de processar (até `ms`), consultando o item. */
export async function esperar<T>(
  consultar: () => Promise<T>,
  pronto: (v: T) => boolean,
  ms: number,
): Promise<T> {
  const fim = Date.now() + ms;
  let v = await consultar();
  while (!pronto(v) && Date.now() < fim) {
    await new Promise((r) => setTimeout(r, 2500));
    v = await consultar();
  }
  return v;
}
