/**
 * Regras puras da conversão Open Finance (Pluggy) → modelo da Caderneta.
 * Separadas do servidor para poderem ser testadas.
 */
import { chave, detectar } from "./import/normalize";
import { BANCOS, bancoDe } from "./import/pipeline";
import type { Categoria, Conexao, Conta } from "./types";

/** Data no fuso de Brasília: a Pluggy manda meia-noite local em UTC ("…T03:00:00Z"). */
export const dataLocal = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * Sinal das transações de cartão. A documentação diz que compra vem positiva,
 * mas o sandbox manda negativa: decide pela maioria (pagamentos de fatura, que
 * têm o sinal contrário, ficam de fora da contagem). true = inverter.
 */
export function inverterSinalCartao(
  txs: { amount: number; description: string }[],
): boolean {
  const compras = txs.filter((t) => !detectar(t.description).tipo);
  if (!compras.length) return false;
  const positivas = compras.filter((t) => t.amount > 0).length;
  return positivas / compras.length > 0.6;
}

/** Categorias da Pluggy (em inglês) → categorias padrão da Caderneta. */
const MAPA_CATEGORIAS: [RegExp, string][] = [
  [/food delivery|delivery/i, "delivery"],
  [/grocer|supermarket|food and beverage stores/i, "mercado"],
  [
    /taxi|ride|gas station|fuel|parking|toll|public transport|transportation|automotive|vehicle/i,
    "transporte",
  ],
  [
    /housing|rent|electricity|water|utilities|telecom|internet|mobile|phone|condo/i,
    "moradia",
  ],
  [/pharma|drugstore|health|gym|fitness|dentist|hospital|clinic|lab/i, "saude"],
  [/streaming|subscription|digital services|software/i, "assinaturas"],
  [/salary|payroll|wages/i, "salario"],
  [/education|school|universit|course|book/i, "educacao"],
  [/gift|donation/i, "presentes"],
  [/home|house|furniture|decor/i, "casa"],
  [/shopping|clothing|electronics|department store|marketplace/i, "compras"],
  [
    /leisure|entertainment|restaurant|bar|ticket|gaming|travel|hotel|airline|cinema/i,
    "lazer",
  ],
];

/** Categoria da Caderneta para a categoria da Pluggy, se o usuário ainda a tiver. */
export function categoriaDaPluggy(
  categoria: string | null | undefined,
  categorias: Categoria[],
): string | undefined {
  if (!categoria) return undefined;
  // Movimentos neutros já são tratados pelo detector (fatura, transferência).
  if (/transfer|credit card payment|investment/i.test(categoria))
    return undefined;
  const achada = MAPA_CATEGORIAS.find(([re]) => re.test(categoria))?.[1];
  return achada && categorias.some((c) => c.id === achada) ? achada : undefined;
}

/** Palavras-chave do banco (as mesmas da importação de arquivos) a partir do nome do conector. */
export function bancoDoConector(nome: string) {
  const alvo = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return BANCOS.find((b) => b.re.test(alvo))?.banco ?? nome.toLowerCase();
}

/**
 * Conta já cadastrada (de importação por arquivo) que deve passar a ser
 * atualizada pela conexão: mesmo banco e mesmo tipo, e só uma candidata.
 */
export function contaParaVincular(
  contas: Conta[],
  conector: string,
  tipo: Conta["tipo"],
): Conta | undefined {
  const b = bancoDe(bancoDoConector(conector));
  const nomeConector = chave(conector);
  const candidatas = contas.filter(
    (c) =>
      !c.externalId &&
      c.tipo === tipo &&
      ((b && bancoDe(c.banco)?.nome === b.nome) ||
        (!!c.banco && chave(c.banco) === nomeConector)),
  );
  return candidatas.length === 1 ? candidatas[0] : undefined;
}

/* ── Situação de uma conexão, para a tela ────────────────────────────────── */

export type SituacaoConexao =
  | { tipo: "ok" }
  | { tipo: "atualizando" }
  | { tipo: "acao"; texto: string }
  | { tipo: "erro"; texto: string };

export function situacao(c: Conexao, agora = Date.now()): SituacaoConexao {
  if (c.status === "UPDATING") return { tipo: "atualizando" };
  if (c.status === "LOGIN_ERROR")
    return {
      tipo: "acao",
      texto: "O banco recusou o acesso. Reconecte para continuar.",
    };
  if (c.status === "WAITING_USER_INPUT" || c.status === "WAITING_USER_ACTION")
    return { tipo: "acao", texto: "O banco pede uma confirmação sua." };
  if (
    c.execucao === "USER_AUTHORIZATION_REVOKED" ||
    c.execucao === "USER_AUTHORIZATION_NOT_GRANTED"
  )
    return {
      tipo: "acao",
      texto: "A autorização foi revogada no banco. Reconecte.",
    };
  if (c.consentimentoAte) {
    const dias = (new Date(c.consentimentoAte).getTime() - agora) / 86400_000;
    if (dias < 0)
      return {
        tipo: "acao",
        texto: "A autorização venceu. Renove para continuar.",
      };
    if (dias < 15)
      return {
        tipo: "acao",
        texto: `A autorização vence em ${Math.ceil(dias)} dia${Math.ceil(dias) === 1 ? "" : "s"}.`,
      };
  }
  if (c.status === "OUTDATED")
    return {
      tipo: "erro",
      texto: "A última atualização falhou. Tentamos de novo mais tarde.",
    };
  return { tipo: "ok" };
}
