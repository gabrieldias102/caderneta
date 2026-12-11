import { NextResponse } from "next/server";
import { autenticado, erro } from "@/server/http";
import {
  erroDaIA,
  iaConfigurada,
  importacaoIAAutorizada,
  lerPdfComIA,
} from "@/server/importacao-ia";
import { consumir } from "@/server/planos";

export const maxDuration = 120;

/** As funções da Vercel aceitam até ~4,5 MB de corpo. */
const MAX_PDF = 4 * 1024 * 1024;

/**
 * Lê com a IA um PDF que a leitura no navegador não entendeu. O arquivo vai
 * para a Anthropic só para esta leitura e não é guardado aqui.
 */
export const POST = autenticado(async (req, user) => {
  if (!iaConfigurada()) return erro("A IA não está configurada.", 503);
  if (!(await importacaoIAAutorizada(user.id)))
    return erro("Permita a IA na importação primeiro.", 403);

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return erro("Envie o PDF", 400);
  if (arquivo.size > MAX_PDF)
    return erro("PDF grande demais para a IA (máximo 4 MB).", 413);
  const buf = Buffer.from(await arquivo.arrayBuffer());
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-")
    return erro("O arquivo não é um PDF.", 400);

  const cota = await consumir(user.id, "iaImportacaoDia");
  if (!cota.ok)
    return erro(
      `Você usou os ${cota.limite} pedidos de IA de hoje do plano ${cota.plano.nome}.`,
      429,
    );
  try {
    return NextResponse.json(await lerPdfComIA(buf));
  } catch (e) {
    const { msg, status } = erroDaIA(e);
    return erro(msg, status);
  }
});
