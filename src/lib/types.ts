import type { DocumentoId } from "./documentos";
import type { PaletaId } from "./paletas";
import type { PlanoId } from "./planos";

export type ISODate = string; // 'YYYY-MM-DD'

export interface Categoria {
  id: string;
  nome: string;
}

export interface Conta {
  id: string;
  nome: string;
  tipo: "conta" | "cartao";
  sub: string;
  /** Palavras que identificam o banco em nomes de arquivo / cabeçalhos. */
  banco?: string;
  saldo?: number;
  ultimoExtrato?: string;
  limite?: number;
  faturaAtual?: number;
  fechamento?: ISODate;
  vencimento?: ISODate;
  /** Conexão Open Finance que mantém a conta atualizada (só leitura). */
  conexaoId?: string;
  /** Id da conta no provedor (só leitura). */
  externalId?: string;
}

export interface Parcela {
  atual: number;
  total: number;
}

export interface Lancamento {
  id: string;
  data: ISODate;
  descricaoOriginal: string;
  /** Texto mostrado na lista. */
  descricao: string;
  /** Estabelecimento normalizado ("iFood", "Uber"…). Vazio para neutros. */
  estabelecimento: string;
  /** Negativo = saída. */
  valor: number;
  contaId: string;
  categoriaId?: string;
  /** Movimentações neutras: não entram em despesas, saldo, orçamentos nem relatórios. */
  tipo?: "fatura" | "transferencia";
  pix?: { pessoaFisica: boolean };
  parcela?: Parcela;
  compartilhado?: boolean;
  importacaoId?: string;
  origem: "arquivo" | "manual" | "exemplo" | "openfinance";
  /** Id da transação no banco/provedor (só leitura). */
  externalId?: string;
}

/** Conexão com um banco via Open Finance (mantida pelo servidor). */
export interface Conexao {
  id: string;
  conector: string;
  imagem?: string;
  cor?: string;
  /** UPDATED, UPDATING, LOGIN_ERROR, OUTDATED, WAITING_USER_INPUT… */
  status: string;
  execucao?: string;
  erro?: string;
  /** ISO; ausente = consentimento sem prazo. */
  consentimentoAte?: string;
  sincronizadaEm?: string;
}

/** Agente: rotina do servidor que vigia os dados e gera avisos. */
export interface Agente {
  id: string;
  /** Tipo do catálogo (lib/agentes/catalogo). */
  tipo: string;
  ativo: boolean;
  params: Record<string, number>;
  /** Também avisa por e-mail. */
  email: boolean;
  ultimaExecucao?: string;
}

export interface Aviso {
  id: string;
  agenteId?: string;
  tipo: string;
  titulo: string;
  texto: string;
  href?: string;
  lido: boolean;
  /** ISO */
  criadoEm: string;
}

export interface Investimento {
  id: string;
  conexaoId: string;
  nome: string;
  tipo: string;
  subtipo?: string;
  saldo: number;
  instituicao?: string;
  vencimento?: ISODate;
}

/** Dinheiro posto (positivo) ou tirado (negativo) de uma meta. */
export interface Aporte {
  id: string;
  data: ISODate;
  valor: number;
  /** O que já estava guardado ao criar a meta: conta no total, não no ritmo. */
  inicial?: boolean;
}

/** Objetivo de guardar dinheiro (reserva, viagem, entrada do apartamento…). */
export interface Meta {
  id: string;
  nome: string;
  alvo: number;
  /** Até quando (último dia do mês escolhido). Sem prazo = guardar no seu ritmo. */
  prazo?: ISODate;
  /** O valor guardado é o saldo desta conta ou investimento, em vez da soma dos aportes. */
  vinculo?: { tipo: "conta" | "investimento"; id: string };
  aportes: Aporte[];
  criadaEm: ISODate;
}

export interface Regra {
  id: string;
  estabelecimento: string;
  categoriaId: string;
  origem: string;
}

export interface Importacao {
  id: string;
  arquivo: string;
  contaId: string;
  data: ISODate;
  total: number;
  ignorados: number;
}

export type Confianca =
  "voce" | "regra" | "alta" | "media" | "baixa" | "nenhuma";

export interface ItemRevisao {
  k: string;
  data: ISODate;
  descricaoOriginal: string;
  estabelecimento: string;
  valor: number;
  categoriaId: string;
  confianca: number;
  porRegra: boolean;
  editado: boolean;
  ignorado: boolean;
  tipo?: "fatura" | "transferencia";
  pix?: { pessoaFisica: boolean };
  parcela?: Parcela;
  /** Data (dd/mm) do lançamento que parece ser o mesmo. */
  duplicataDe?: string;
  /** Categoria sugerida pela IA (não por regra, histórico ou palavra-chave). */
  porIA?: boolean;
}

export interface GastoParceiro {
  id: string;
  data: ISODate;
  descricao: string;
  valor: number;
}

export interface Prefs {
  budget: boolean;
  thr: number;
  fatura: boolean;
  pix: boolean;
  dup: boolean;
  weekly: boolean;
  /** "paleta" usa a paleta escolhida em `paleta` (ver lib/paletas). */
  tema: "sistema" | "claro" | "escuro" | "paleta";
  paleta: PaletaId;
  confStyle: "medidor" | "porcentagem";
}

export interface Grupo {
  nome: string;
  parceiro: { nome: string; iniciais: string; entrouEm: string };
  split: number;
  acertadoEm?: ISODate;
  convites: string[];
  gastosParceiro: GastoParceiro[];
}

export interface DataState {
  version: number;
  nome: string;
  /** Só leitura: vem da conta do usuário. */
  email?: string;
  /** Só leitura: situação da conta (não sincroniza). */
  conta?: InfoConta;
  categorias: Categoria[];
  contas: Conta[];
  lancamentos: Lancamento[];
  regras: Regra[];
  orcamentos: Record<string, number>;
  importacoes: Importacao[];
  metas: Meta[];
  prefs: Prefs;
  /** Grupo de contas compartilhadas; ausente até o usuário criar um. */
  grupo?: Grupo;
  resumoIA?: { mes: string; texto: string };
  /** Só leitura: conexões com bancos e investimentos que elas trazem. */
  conexoes?: Conexao[];
  investimentos?: Investimento[];
  /** Só leitura: agentes e os avisos que eles geraram (mudam pela API). */
  agentes?: Agente[];
  avisos?: Aviso[];
}

export interface InfoConta {
  emailVerificado: boolean;
  plano: { id: PlanoId; nome: string };
  /** Termos ou política em versão ainda não aceita. */
  documentosPendentes: DocumentoId[];
  /** Autorizou o assistente de IA a ler os lançamentos. */
  assistente?: boolean;
  /** Autorizou a IA a categorizar e ler PDFs na importação. */
  importacaoIA?: boolean;
}

export type Colecao =
  | "lancamentos"
  | "categorias"
  | "contas"
  | "regras"
  | "importacoes"
  | "orcamentos"
  | "metas"
  | "conexoes"
  | "investimentos"
  | "agentes"
  | "avisos";

/** Resposta de `GET /api/sync?desde=N`: o que mudou no servidor desde a revisão N. */
export interface Alteracoes {
  rev: number;
  /** Os dados foram substituídos por inteiro: recarregar tudo. */
  reset?: true;
  lancamentos?: Lancamento[];
  categorias?: (Categoria & { ordem: number })[];
  contas?: (Conta & { ordem: number })[];
  regras?: Regra[];
  importacoes?: Importacao[];
  orcamentos?: { categoriaId: string; limite: number }[];
  metas?: Meta[];
  conexoes?: Conexao[];
  investimentos?: Investimento[];
  agentes?: Agente[];
  avisos?: Aviso[];
  exclusoes?: Partial<Record<Colecao, string[]>>;
  perfil?: {
    nome: string;
    prefs: Prefs;
    grupo: Grupo | null;
    resumoIA: { mes: string; texto: string } | null;
  };
}
