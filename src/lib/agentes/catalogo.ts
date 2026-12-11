/** Tipos de agente que o usuário pode ativar, com os parâmetros de cada um. */

export interface ParamAgente {
  chave: string;
  rotulo: string;
  unidade: "%" | "dias" | "R$";
  min: number;
  max: number;
  passo: number;
  padrao: number;
}

export interface TipoAgente {
  nome: string;
  descricao: string;
  /** Quando roda, em palavras, para a tela. */
  quando: string;
  params: ParamAgente[];
}

export const AGENTES = {
  orcamento: {
    nome: "Vigia de orçamento",
    descricao:
      "Avisa quando uma categoria chega a uma parte do orçamento do mês e quando estoura.",
    quando: "Todo dia e depois de cada atualização do banco",
    params: [
      {
        chave: "pct",
        rotulo: "Avisar ao chegar em",
        unidade: "%",
        min: 50,
        max: 100,
        passo: 5,
        padrao: 80,
      },
    ],
  },
  fatura: {
    nome: "Lembrete de fatura",
    descricao:
      "Avisa antes do vencimento de cada cartão, com o valor da fatura.",
    quando: "Todo dia",
    params: [
      {
        chave: "dias",
        rotulo: "Avisar com antecedência de",
        unidade: "dias",
        min: 1,
        max: 15,
        passo: 1,
        padrao: 5,
      },
    ],
  },
  gasto_alto: {
    nome: "Gasto fora do padrão",
    descricao:
      "Avisa de despesas a partir de um valor ou muito acima do normal da categoria.",
    quando: "Todo dia e depois de cada atualização do banco",
    params: [
      {
        chave: "valor",
        rotulo: "Despesas a partir de",
        unidade: "R$",
        min: 50,
        max: 100000,
        passo: 50,
        padrao: 500,
      },
    ],
  },
  assinaturas: {
    nome: "Detetive de assinaturas",
    descricao:
      "Encontra cobranças que se repetem todo mês e avisa quando aparece uma nova ou quando o valor sobe.",
    quando: "Todo dia",
    params: [],
  },
  saldo_baixo: {
    nome: "Saldo baixo",
    descricao: "Avisa quando o saldo de uma conta fica abaixo de um valor.",
    quando: "Todo dia e depois de cada atualização do banco",
    params: [
      {
        chave: "valor",
        rotulo: "Avisar abaixo de",
        unidade: "R$",
        min: 0,
        max: 1000000,
        passo: 50,
        padrao: 200,
      },
    ],
  },
  metas: {
    nome: "Acompanhamento de metas",
    descricao:
      "Comemora quando uma meta é concluída, avisa quando o prazo passa e, a partir de um dia do mês, lembra quanto falta guardar no mês para seguir no ritmo.",
    quando: "Todo dia e depois de cada atualização do banco",
    params: [
      {
        chave: "dia",
        rotulo: "Lembrar a partir do dia",
        unidade: "dias",
        min: 1,
        max: 28,
        passo: 1,
        padrao: 20,
      },
    ],
  },
  resumo_semanal: {
    nome: "Resumo semanal",
    descricao:
      "Toda segunda, um resumo da semana anterior em linguagem simples, comparado com as semanas de antes.",
    quando: "Às segundas",
    params: [],
  },
} satisfies Record<string, TipoAgente>;

export type TipoAgenteId = keyof typeof AGENTES;

export const TIPOS_AGENTE = Object.keys(AGENTES) as TipoAgenteId[];

export const ehTipoAgente = (t: string): t is TipoAgenteId => t in AGENTES;

/** Parâmetros completos: padrões + os informados, presos aos limites de cada um. */
export function paramsValidos(
  tipo: TipoAgenteId,
  dados: Record<string, unknown> = {},
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of (AGENTES[tipo] as TipoAgente).params) {
    const v = Number(dados[p.chave]);
    out[p.chave] = Number.isFinite(v)
      ? Math.min(p.max, Math.max(p.min, v))
      : p.padrao;
  }
  return out;
}
