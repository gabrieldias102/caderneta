import { NextResponse } from "next/server";
import { dataLocal } from "@/lib/openfinance";
import {
  apagarConversa,
  assistenteAutorizado,
  conversaExiste,
  listarConversas,
  mensagensDa,
  responder,
} from "@/server/assistente";
import { carregarEstado } from "@/server/dados";
import { autenticado, erro, lerJson } from "@/server/http";
import { consumir } from "@/server/planos";
import { perguntaSchema } from "@/server/validacao";

export const maxDuration = 120;

const UUID = /^[0-9a-f-]{36}$/i;

/** Sem `conversa`: lista as conversas. Com `conversa`: as mensagens dela. */
export const GET = autenticado(async (req, user) => {
  const id = new URL(req.url).searchParams.get("conversa");
  if (!id)
    return NextResponse.json({ conversas: await listarConversas(user.id) });
  if (!UUID.test(id) || !(await conversaExiste(user.id, id)))
    return erro("Conversa não encontrada", 404);
  return NextResponse.json({ mensagens: await mensagensDa(user.id, id) });
});

export const DELETE = autenticado(async (req, user) => {
  const id = new URL(req.url).searchParams.get("conversa") ?? "";
  if (!UUID.test(id)) return erro("Conversa não encontrada", 404);
  await apagarConversa(user.id, id);
  return NextResponse.json({ ok: true });
});

/**
 * Pergunta ao assistente. A resposta vem em NDJSON, um evento por linha
 * (`conversa`, `ferramenta`, `texto`, `erro`, `fim`), para a tela mostrar o
 * texto à medida que é escrito.
 */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, perguntaSchema);
  if (!body.ok) return body.res;
  const { conversaId, texto } = body.data;

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return erro("O assistente não está configurado neste servidor", 503);
  if (!(await assistenteAutorizado(user.id)))
    return erro(
      "Autorize o assistente a ler seus lançamentos para usá-lo",
      403,
    );
  if (conversaId && !(await conversaExiste(user.id, conversaId)))
    return erro("Conversa não encontrada", 404);

  const cota = await consumir(user.id, "mensagensMes");
  if (!cota.ok)
    return erro(
      `Você usou as ${cota.limite} perguntas do mês do plano ${cota.plano.nome}.`,
      429,
    );

  const estado = await carregarEstado(user);
  const eventos = responder({
    userId: user.id,
    conversaId,
    texto,
    estado,
    hoje: dataLocal(new Date().toISOString()),
    signal: req.signal,
  });
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const { value, done } = await eventos.next();
        if (done) return ctrl.close();
        ctrl.enqueue(enc.encode(JSON.stringify(value) + "\n"));
      } catch (e) {
        console.error("assistente: stream falhou", e);
        ctrl.enqueue(
          enc.encode(
            JSON.stringify({
              t: "erro",
              mensagem: "Algo deu errado. Tente de novo.",
            }) + "\n",
          ),
        );
        ctrl.close();
      }
    },
    async cancel() {
      await eventos.return(undefined);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
});
