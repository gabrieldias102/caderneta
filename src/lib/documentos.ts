/**
 * Versões dos documentos legais. Ao mudar o texto de forma relevante, troque a
 * versão: quem aceitou a anterior vê o aviso para aceitar de novo.
 */
export const VERSOES_DOCUMENTOS = {
  termos: "2026-12-10",
  privacidade: "2026-12-12",
} as const;

/**
 * Versão do texto de autorização do assistente de IA. Mudar o que ele envia à
 * IA exige uma versão nova (e um novo "Permitir" de cada pessoa).
 */
export const VERSAO_ASSISTENTE = "2026-12-10";

/**
 * Versão do texto de autorização da IA na importação (categorizar lançamentos
 * e ler PDFs). Mesma regra: mudou o que vai à IA, versão nova.
 */
export const VERSAO_IMPORTACAO_IA = "2026-12-11";

export type DocumentoId = keyof typeof VERSOES_DOCUMENTOS;

export const NOMES_DOCUMENTOS: Record<DocumentoId, string> = {
  termos: "Termos de Uso",
  privacidade: "Política de Privacidade",
};
