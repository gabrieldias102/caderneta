import { NextResponse } from "next/server";
import { autenticado, erro, lerJson } from "@/server/http";
import { conexaoDoUsuario } from "@/server/conexoes";
import { removerConexao } from "@/server/openfinance";
import { excluirItem, PluggyErro } from "@/server/pluggy";
import { itemSchema } from "@/server/validacao";

/**
 * Desconecta o banco: apaga o item no provedor (que revoga o consentimento
 * do Open Finance) e a conexão aqui. Contas e lançamentos já trazidos ficam.
 */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, itemSchema);
  if (!body.ok) return body.res;
  const { itemId } = body.data;
  if (!(await conexaoDoUsuario(user.id, itemId)))
    return erro("Conexão não encontrada", 404);
  try {
    await excluirItem(itemId);
  } catch (e) {
    // Já apagado no provedor: segue e remove aqui.
    if (!(e instanceof PluggyErro && e.status === 404)) {
      console.error("excluir item falhou", e);
      return erro("Não foi possível desconectar agora", 502);
    }
  }
  await removerConexao(user.id, itemId);
  return NextResponse.json({ ok: true });
});
