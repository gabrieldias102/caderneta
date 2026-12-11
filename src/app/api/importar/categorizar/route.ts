import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { categorias } from "@/db/schema";
import { autenticado, erro, lerJson } from "@/server/http";
import {
  categorizar,
  erroDaIA,
  iaConfigurada,
  importacaoIAAutorizada,
} from "@/server/importacao-ia";
import { consumir } from "@/server/planos";
import { categorizarSchema } from "@/server/validacao";

export const maxDuration = 60;

/**
 * Sugere categorias para os lançamentos de uma importação que as regras e o
 * histórico não resolveram. Recebe só descrição e valor de cada um.
 */
export const POST = autenticado(async (req, user) => {
  const body = await lerJson(req, categorizarSchema);
  if (!body.ok) return body.res;
  if (!iaConfigurada()) return erro("A IA não está configurada.", 503);
  if (!(await importacaoIAAutorizada(user.id)))
    return erro("Permita a IA na importação primeiro.", 403);
  const cota = await consumir(user.id, "iaImportacaoDia");
  if (!cota.ok)
    return erro(
      `Você usou os ${cota.limite} pedidos de IA de hoje do plano ${cota.plano.nome}.`,
      429,
    );

  // As categorias vêm do banco, não do navegador.
  const cats = await db
    .select({ id: categorias.id, nome: categorias.nome })
    .from(categorias)
    .where(eq(categorias.userId, user.id));
  try {
    const validas = new Set(cats.map((c) => c.id));
    const sugestoes = (await categorizar(body.data.itens, cats)).map((s) =>
      s.categoriaId && !validas.has(s.categoriaId)
        ? { ...s, categoriaId: null }
        : s,
    );
    return NextResponse.json({ sugestoes });
  } catch (e) {
    const { msg, status } = erroDaIA(e);
    return erro(msg, status);
  }
});
