import { NextResponse } from "next/server";
import { permitirTentativa } from "@/server/auth";
import { autenticado, erro, lerJson } from "@/server/http";
import { conexaoDoUsuario } from "@/server/conexoes";
import { sincronizarConexao } from "@/server/openfinance";
import { atualizarItem } from "@/server/pluggy";
import { itemSchema } from "@/server/validacao";

export const maxDuration = 60;

/**
 * "Atualizar agora": importa o que o provedor já tem e, se a última
 * atualização do banco tiver mais de 1 h, pede dados novos ao banco (o
 * resultado chega pelo webhook ou na próxima atualização).
 */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, itemSchema);
  if (!body.ok) return body.res;
  const { itemId } = body.data;
  const con = await conexaoDoUsuario(user.id, itemId);
  if (!con) return erro("Conexão não encontrada", 404);
  if (!(await permitirTentativa(`sinc:${user.id}`, 10, 60 * 60_000)))
    return erro("Muitas atualizações seguidas. Tente daqui a pouco.", 429);

  let pedido = false;
  if (
    !con.sincronizadaEm ||
    Date.now() - con.sincronizadaEm.getTime() > 60 * 60_000
  ) {
    // Pode falhar (limite do Open Finance, banco que exige confirmação): segue com o que há.
    pedido = await atualizarItem(itemId)
      .then(() => true)
      .catch((e) => {
        console.warn("PATCH item falhou", itemId, String(e));
        return false;
      });
  }
  try {
    const r = await sincronizarConexao(user.id, itemId);
    return NextResponse.json({ ...r, pedido });
  } catch (e) {
    console.error("sincronização falhou", e);
    return erro("Não foi possível atualizar agora", 502);
  }
});
