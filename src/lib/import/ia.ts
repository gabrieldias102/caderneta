/**
 * Partes puras da IA na importação: o que vai para a IA, como aplicar o que
 * ela devolve e como validar os lançamentos que ela lê de um PDF. A chamada
 * à IA em si fica no servidor (src/server/importacao-ia.ts).
 */
import type { ItemRevisao } from "../types";
import type { RawTx } from "./parsers";

/** Itens por pedido de categorização (o resto fica com a sugestão local). */
export const MAX_ITENS_IA = 200;

/** O que a IA recebe de cada item: só o necessário para categorizar. */
export interface ItemParaIA {
  k: string;
  descricao: string;
  valor: number;
}

export interface SugestaoIA {
  k: string;
  categoriaId: string | null;
  confianca: number;
}

/**
 * Itens que valem perguntar à IA: sem regra, sem edição sua, não neutros
 * (fatura/transferência), não Pix para pessoa física (só você sabe para quem
 * foi) e sem sugestão local de confiança alta.
 */
export function paraCategorizar(rows: ItemRevisao[]): ItemParaIA[] {
  return rows
    .filter(
      (r) =>
        !r.tipo &&
        !r.ignorado &&
        !r.porRegra &&
        !r.editado &&
        !r.pix?.pessoaFisica &&
        (!r.categoriaId || r.confianca < 0.85),
    )
    .slice(0, MAX_ITENS_IA)
    .map((r) => ({
      k: r.k,
      descricao: r.descricaoOriginal || r.estabelecimento,
      valor: r.valor,
    }));
}

/**
 * Aplica as sugestões da IA. Só troca a categoria quando a IA está mais
 * confiante que a sugestão local, a categoria existe e o item ainda pode
 * mudar (você não o editou nesse meio-tempo).
 */
export function aplicarSugestoes(
  rows: ItemRevisao[],
  sugestoes: SugestaoIA[],
  categoriasValidas: Set<string>,
): ItemRevisao[] {
  const por = new Map(sugestoes.map((s) => [s.k, s]));
  return rows.map((r) => {
    const s = por.get(r.k);
    if (!s?.categoriaId || !categoriasValidas.has(s.categoriaId)) return r;
    if (r.editado || r.porRegra || r.tipo || r.pix?.pessoaFisica) return r;
    // A IA nunca chega a "certeza": quem confirma é você.
    const confianca = Math.max(0, Math.min(0.95, s.confianca));
    if (r.categoriaId && confianca <= r.confianca) return r;
    return { ...r, categoriaId: s.categoriaId, confianca, porIA: true };
  });
}

export interface LancamentoExtraido {
  data: string;
  descricao: string;
  valor: number;
}

const dataValida = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};

/** Lançamentos lidos de um PDF pela IA → linhas do importador, descartando o que não for válido. */
export function linhasDoPdf(extraidos: LancamentoExtraido[]): RawTx[] {
  return extraidos.flatMap((x) => {
    const descricao = x.descricao?.replace(/\s+/g, " ").trim().slice(0, 200);
    const valor = Math.round(Number(x.valor) * 100) / 100;
    if (!descricao || !dataValida(x.data) || !Number.isFinite(valor) || !valor)
      return [];
    return [{ data: x.data, descricaoOriginal: descricao, valor }];
  });
}
