import { NextResponse } from "next/server";
import {
  alterarAgente,
  criarAgente,
  ErroAgente,
  executarAgentes,
  removerAgente,
} from "@/server/agentes";
import { autenticado, erro, lerJson } from "@/server/http";
import { alterarAgenteSchema, novoAgenteSchema } from "@/server/validacao";

export const maxDuration = 60;

const tratar = (e: unknown) => {
  if (e instanceof ErroAgente) return erro(e.message, e.status);
  throw e;
};

/** Roda o agente na hora, para a pessoa ver o resultado sem esperar o dia seguinte. */
const rodar = (userId: string, id: string) =>
  executarAgentes(userId, "manual", { so: id }).catch((e) => {
    console.error("primeira execução falhou", id, e);
    return 0;
  });

/** Ativa um agente (um por tipo). */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, novoAgenteSchema);
  if (!body.ok) return body.res;
  try {
    const id = await criarAgente(user.id, body.data);
    return NextResponse.json({ id, avisos: await rodar(user.id, id) });
  } catch (e) {
    return tratar(e);
  }
});

/** Liga/desliga, muda parâmetros ou o aviso por e-mail. */
export const PATCH = autenticado(async (req, user) => {
  const body = await lerJson(req, alterarAgenteSchema);
  if (!body.ok) return body.res;
  try {
    await alterarAgente(user.id, body.data);
    const ligado = body.data.ativo !== false;
    const avisos =
      ligado && (body.data.ativo || body.data.params)
        ? await rodar(user.id, body.data.id)
        : 0;
    return NextResponse.json({ ok: true, avisos });
  } catch (e) {
    return tratar(e);
  }
});

export const DELETE = autenticado(async (req, user) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id || id.length > 40) return erro("Informe o agente", 400);
  try {
    await removerAgente(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return tratar(e);
  }
});
