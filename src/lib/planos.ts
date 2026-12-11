/**
 * Planos e limites. Os limites valem no servidor (src/server/planos.ts); o
 * cliente só os mostra. `Infinity` = sem limite.
 *
 * Bancos e agentes ainda não existem no app: os números já ficam aqui para a
 * conexão com bancos (Open Finance) e os agentes entrarem com o limite pronto.
 */
export type PlanoId = "gratis" | "pro" | "premium";

export interface Limites {
  /** Conexões com bancos via Open Finance. */
  bancos: number;
  /** Agentes/rotinas automáticas ativas. */
  agentes: number;
  /** Mensagens no chat com a IA, por mês. */
  mensagensMes: number;
  /** Resumos do mês gerados por IA, por dia. */
  resumosDia: number;
  /** Pedidos à IA na importação (categorizar ou ler um PDF), por dia. */
  iaImportacaoDia: number;
}

export interface Plano {
  id: PlanoId;
  nome: string;
  /** Preço mensal em reais (0 = grátis). Referência para a tela de planos. */
  precoMes: number;
  limites: Limites;
}

export const PLANOS: Record<PlanoId, Plano> = {
  gratis: {
    id: "gratis",
    nome: "Grátis",
    precoMes: 0,
    limites: {
      bancos: 1,
      agentes: 1,
      mensagensMes: 30,
      resumosDia: 3,
      iaImportacaoDia: 10,
    },
  },
  pro: {
    id: "pro",
    nome: "Pro",
    precoMes: 19.9,
    limites: {
      bancos: 5,
      agentes: 5,
      mensagensMes: 500,
      resumosDia: 10,
      iaImportacaoDia: 60,
    },
  },
  premium: {
    id: "premium",
    nome: "Premium",
    precoMes: 49.9,
    limites: {
      bancos: Infinity,
      agentes: 20,
      mensagensMes: Infinity,
      resumosDia: 20,
      iaImportacaoDia: 200,
    },
  },
};
