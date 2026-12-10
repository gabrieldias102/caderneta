/**
 * Versões dos documentos legais. Ao mudar o texto de forma relevante, troque a
 * versão: quem aceitou a anterior vê o aviso para aceitar de novo.
 */
export const VERSOES_DOCUMENTOS = {
  termos: "2026-12-10",
  privacidade: "2026-12-10",
} as const;

export type DocumentoId = keyof typeof VERSOES_DOCUMENTOS;

export const NOMES_DOCUMENTOS: Record<DocumentoId, string> = {
  termos: "Termos de Uso",
  privacidade: "Política de Privacidade",
};
