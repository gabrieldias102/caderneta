import { NextResponse } from "next/server";
import { autenticado, erro, lerJson } from "@/server/http";
import { conexaoDoUsuario, esperar, totalConexoes } from "@/server/conexoes";
import { registrarConexao, sincronizarConexao } from "@/server/openfinance";
import { buscarItem, excluirItem, PluggyErro } from "@/server/pluggy";
import { planoDe } from "@/server/planos";
import { itemSchema } from "@/server/validacao";

export const maxDuration = 60;

/**
 * Registra o item criado pelo widget e faz a primeira importação. O item
 * precisa ter sido criado com o token deste usuário (clientUserId), senão
 * qualquer um poderia anexar o banco de outra pessoa pelo id.
 */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, itemSchema);
  if (!body.ok) return body.res;
  const { itemId } = body.data;

  let item;
  try {
    item = await buscarItem(itemId);
  } catch (e) {
    if (e instanceof PluggyErro && (e.status === 404 || e.status === 400))
      return erro("Conexão não encontrada", 404);
    console.error("buscar item falhou", e);
    return erro("Não foi possível falar com o banco agora", 502);
  }
  if (item.clientUserId !== user.id) return erro("Conexão não encontrada", 404);

  const ja = await conexaoDoUsuario(user.id, itemId);
  if (!ja) {
    const plano = await planoDe(user.id);
    if ((await totalConexoes(user.id)) >= plano.limites.bancos) {
      // Passou do limite (duas abas, por exemplo): desfaz no provedor.
      await excluirItem(itemId).catch(() => {});
      return erro(`Limite de bancos do plano ${plano.nome} atingido`, 403);
    }
  }
  await registrarConexao(user.id, item);

  // O banco costuma levar alguns segundos: espera um pouco antes de importar.
  try {
    await esperar(
      () => buscarItem(itemId),
      (i) => i.status !== "UPDATING",
      40_000,
    );
    const r = await sincronizarConexao(user.id, itemId);
    return NextResponse.json(r);
  } catch (e) {
    console.error("primeira sincronização falhou", e);
    // A conexão está salva: o cron/webhook tenta de novo.
    return NextResponse.json({ pronto: false, erro: true });
  }
});
