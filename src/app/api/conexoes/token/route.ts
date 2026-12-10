import { NextResponse } from "next/server";
import { autenticado, erro, lerJson } from "@/server/http";
import {
  conexaoDoUsuario,
  sandboxLiberado,
  totalConexoes,
  urlWebhook,
} from "@/server/conexoes";
import { criarConnectToken, pluggyConfigurada } from "@/server/pluggy";
import { planoDe } from "@/server/planos";
import { tokenConexaoSchema } from "@/server/validacao";

/**
 * Token para abrir o widget da Pluggy no navegador. Sem `itemId`, é uma
 * conexão nova (conta no limite do plano); com `itemId`, reconecta/renova uma
 * existente do próprio usuário.
 */
export const POST = autenticado(async (req, user) => {
  if (!pluggyConfigurada())
    return erro("Conexão com bancos não configurada neste servidor", 503);
  const body = await lerJson(req, tokenConexaoSchema);
  if (!body.ok) return body.res;
  const { itemId } = body.data;

  if (itemId) {
    if (!(await conexaoDoUsuario(user.id, itemId)))
      return erro("Conexão não encontrada", 404);
  } else {
    const plano = await planoDe(user.id);
    if ((await totalConexoes(user.id)) >= plano.limites.bancos)
      return erro(
        `O plano ${plano.nome} permite ${plano.limites.bancos} banco${plano.limites.bancos === 1 ? "" : "s"} conectado${plano.limites.bancos === 1 ? "" : "s"}. Desconecte um para conectar outro.`,
        403,
      );
  }

  try {
    const { accessToken } = await criarConnectToken({
      clientUserId: user.id,
      itemId,
      webhookUrl: urlWebhook(),
    });
    return NextResponse.json({ accessToken, sandbox: sandboxLiberado() });
  } catch (e) {
    console.error("connect token falhou", e);
    return erro("Não foi possível iniciar a conexão agora", 502);
  }
});
