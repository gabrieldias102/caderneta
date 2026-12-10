import "server-only";
import { db } from "@/db";
import { consentimentos } from "@/db/schema";
import { VERSOES_DOCUMENTOS, type DocumentoId } from "@/lib/documentos";

/** Registra o aceite da versão atual de cada documento (idempotente). */
export async function registrarAceites(userId: string, docs: DocumentoId[]) {
  if (!docs.length) return;
  await db
    .insert(consentimentos)
    .values(
      docs.map((documento) => ({
        userId,
        documento,
        versao: VERSOES_DOCUMENTOS[documento],
      })),
    )
    .onConflictDoNothing();
}
