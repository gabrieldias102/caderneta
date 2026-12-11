/**
 * Consultas que o assistente de IA pode fazer aos dados do usuário. Todas só
 * leem: recebem o estado já carregado e devolvem objetos pequenos, com valores
 * já calculados, para a IA nunca precisar somar lançamentos ela mesma.
 */
import { kindOf, parcelasAtivas, totais } from "../derive";
import { addMonths, monthOf } from "../format";
import { chave } from "../import/normalize";
import { planoDoMes, progressoMeta, vinculoNome } from "../metas";
import type { DataState, Lancamento } from "../types";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Acha categoria ou conta pelo id ou pelo nome (sem acento, sem caixa). */
function achar<T extends { id: string; nome: string }>(lista: T[], q?: string) {
  if (!q) return undefined;
  const k = chave(q);
  return (
    lista.find((x) => x.id === q) ??
    lista.find((x) => chave(x.nome) === k) ??
    lista.find((x) => chave(x.nome).includes(k))
  );
}

const catNome = (s: DataState, id?: string) =>
  id
    ? (s.categorias.find((c) => c.id === id)?.nome ?? "Sem categoria")
    : "Sem categoria";
const contaNome = (s: DataState, id: string) =>
  s.contas.find((c) => c.id === id)?.nome ?? "—";

const tipoTexto = (t: Lancamento) =>
  t.tipo === "fatura"
    ? "pagamento de fatura"
    : t.tipo
      ? "transferência"
      : t.valor < 0
        ? "despesa"
        : "receita";

function linha(s: DataState, t: Lancamento) {
  return {
    data: t.data,
    descricao: t.descricao || t.estabelecimento || t.descricaoOriginal,
    valor: r2(t.valor),
    tipo: tipoTexto(t),
    categoria: t.tipo ? undefined : catNome(s, t.categoriaId),
    conta: contaNome(s, t.contaId),
    ...(t.parcela ? { parcela: `${t.parcela.atual}/${t.parcela.total}` } : {}),
  };
}

const noPeriodo = (s: DataState, de: string, ate: string) =>
  s.lancamentos.filter((t) => t.data >= de && t.data <= ate);

/** Receitas, despesas e gastos por categoria entre duas datas (inclusive). */
export function resumoPeriodo(s: DataState, de: string, ate: string) {
  const txs = noPeriodo(s, de, ate);
  const { rec, desp, porCat } = totais(txs);
  const despesas = txs.filter((t) => kindOf(t) === "expense");
  const semCategoria = despesas.filter((t) => !t.categoriaId);
  return {
    periodo: { de, ate },
    receitas: r2(rec),
    despesas: r2(desp),
    saldo: r2(rec - desp),
    lancamentos: txs.length,
    porCategoria: Object.entries(porCat)
      .sort((a, b) => b[1] - a[1])
      .map(([id, v]) => ({
        categoria: catNome(s, id),
        valor: r2(v),
        percentual: desp ? Math.round((v / desp) * 100) : 0,
      })),
    semCategoria: {
      quantidade: semCategoria.length,
      valor: r2(-semCategoria.reduce((a, t) => a + t.valor, 0)),
    },
    maioresDespesas: [...despesas]
      .sort((a, b) => a.valor - b.valor)
      .slice(0, 5)
      .map((t) => linha(s, t)),
  };
}

export interface FiltroLancamentos {
  texto?: string;
  categoria?: string;
  conta?: string;
  de?: string;
  ate?: string;
  tipo?: "despesa" | "receita" | "todos";
  valorMinimo?: number;
  valorMaximo?: number;
  limite?: number;
}

/** Lançamentos que batem com o filtro, mais recentes primeiro, com a soma de todos. */
export function buscarLancamentos(s: DataState, f: FiltroLancamentos) {
  const cat = f.categoria ? achar(s.categorias, f.categoria) : undefined;
  const conta = f.conta ? achar(s.contas, f.conta) : undefined;
  if (f.categoria && !cat)
    return {
      erro: `Categoria "${f.categoria}" não existe. Categorias: ${s.categorias.map((c) => c.nome).join(", ")}.`,
    };
  if (f.conta && !conta)
    return {
      erro: `Conta "${f.conta}" não existe. Contas: ${s.contas.map((c) => c.nome).join(", ")}.`,
    };
  const texto = f.texto ? chave(f.texto) : "";
  const achados = s.lancamentos
    .filter((t) => {
      if (f.de && t.data < f.de) return false;
      if (f.ate && t.data > f.ate) return false;
      if (cat && t.categoriaId !== cat.id) return false;
      if (conta && t.contaId !== conta.id) return false;
      const k = kindOf(t);
      if (f.tipo === "despesa" && k !== "expense") return false;
      if (f.tipo === "receita" && k !== "income") return false;
      const abs = Math.abs(t.valor);
      if (f.valorMinimo != null && abs < f.valorMinimo) return false;
      if (f.valorMaximo != null && abs > f.valorMaximo) return false;
      if (
        texto &&
        !chave(
          `${t.descricao} ${t.estabelecimento} ${t.descricaoOriginal}`,
        ).includes(texto)
      )
        return false;
      return true;
    })
    .sort((a, b) => b.data.localeCompare(a.data));
  const limite = Math.min(Math.max(f.limite ?? 30, 1), 100);
  return {
    encontrados: achados.length,
    soma: r2(achados.reduce((a, t) => a + t.valor, 0)),
    mostrando: Math.min(limite, achados.length),
    lancamentos: achados.slice(0, limite).map((t) => linha(s, t)),
  };
}

/** Saldos das contas, faturas dos cartões, investimentos e patrimônio. */
export function contasESaldos(s: DataState) {
  const contas = s.contas.filter((c) => c.tipo === "conta");
  const cartoes = s.contas.filter((c) => c.tipo === "cartao");
  const invs = s.investimentos ?? [];
  const emConta = contas.reduce((a, c) => a + (c.saldo ?? 0), 0);
  const faturas = cartoes.reduce((a, c) => a + (c.faturaAtual ?? 0), 0);
  const investido = invs.reduce((a, i) => a + i.saldo, 0);
  const porTipo: Record<string, number> = {};
  for (const i of invs) porTipo[i.tipo] = r2((porTipo[i.tipo] ?? 0) + i.saldo);
  return {
    contas: contas.map((c) => ({
      nome: c.nome,
      saldo: c.saldo == null ? null : r2(c.saldo),
      atualizacao: c.conexaoId ? "automática (Open Finance)" : c.ultimoExtrato,
    })),
    cartoes: cartoes.map((c) => ({
      nome: c.nome,
      faturaAtual: r2(c.faturaAtual ?? 0),
      limite: c.limite ?? null,
      disponivel: c.limite != null ? r2(c.limite - (c.faturaAtual ?? 0)) : null,
      fechamento: c.fechamento ?? null,
      vencimento: c.vencimento ?? null,
    })),
    investimentos: { total: r2(investido), porTipo },
    patrimonio: r2(emConta + investido - faturas),
  };
}

/** Limite e gasto de cada orçamento no mês (yyyy-mm). */
export function orcamentosDoMes(s: DataState, mes: string) {
  const { porCat } = totais(
    s.lancamentos.filter((t) => monthOf(t.data) === mes),
  );
  const linhas = Object.entries(s.orcamentos)
    .filter(([, l]) => l > 0)
    .map(([id, limite]) => {
      const gasto = r2(porCat[id] ?? 0);
      return {
        categoria: catNome(s, id),
        limite,
        gasto,
        restante: r2(limite - gasto),
        percentual: Math.round((gasto / limite) * 100),
      };
    })
    .sort((a, b) => b.percentual - a.percentual);
  return {
    mes,
    orcamentos: linhas,
    ...(linhas.length
      ? {}
      : { aviso: "O usuário não definiu nenhum orçamento." }),
  };
}

/** Compras parceladas em andamento e quanto pesam nas próximas faturas. */
export function parcelasFuturas(s: DataState, hoje: string) {
  const ym = monthOf(hoje);
  const ativas = parcelasAtivas(s, ym);
  return {
    totalRestante: r2(ativas.reduce((a, p) => a + p.restantes * p.porMes, 0)),
    proximosMeses: Array.from({ length: 6 }, (_, i) => {
      const k = i + 1;
      return {
        mes: addMonths(ym, k),
        valor: r2(
          ativas.reduce((a, p) => a + (p.restantes >= k ? p.porMes : 0), 0),
        ),
      };
    }),
    compras: ativas.map(({ t, restantes, porMes }) => ({
      descricao: t.descricao,
      conta: contaNome(s, t.contaId),
      parcela: `${t.parcela!.atual}/${t.parcela!.total}`,
      porMes: r2(porMes),
      faltam: restantes,
      faltaPagar: r2(porMes * restantes),
    })),
  };
}

/** Receitas, despesas e principais categorias mês a mês (até 12 meses, até o mês atual). */
export function evolucaoMensal(s: DataState, meses: number, hoje: string) {
  const n = Math.min(Math.max(Math.round(meses), 1), 12);
  const atual = monthOf(hoje);
  return {
    meses: Array.from({ length: n }, (_, i) => addMonths(atual, i - n + 1)).map(
      (ym) => {
        const { rec, desp, porCat } = totais(
          s.lancamentos.filter((t) => monthOf(t.data) === ym),
        );
        return {
          mes: ym,
          ...(ym === atual ? { parcial: true } : {}),
          receitas: r2(rec),
          despesas: r2(desp),
          saldo: r2(rec - desp),
          principaisCategorias: Object.entries(porCat)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([id, v]) => ({ categoria: catNome(s, id), valor: r2(v) })),
        };
      },
    ),
  };
}

const STATUS_TEXTO = {
  concluida: "concluída",
  vencida: "prazo passou sem chegar no alvo",
  no_ritmo: "no ritmo para chegar no prazo",
  atrasada: "abaixo do ritmo necessário para o prazo",
  em_andamento: "em andamento (sem ritmo para comparar)",
  sem_prazo: "sem prazo",
} as const;

/** Metas de economia (progresso, quanto guardar por mês) e o plano do mês. */
export function metasEPlano(s: DataState, hoje: string) {
  const plano = planoDoMes(s, hoje);
  return {
    metas: s.metas.map((m) => {
      const p = progressoMeta(s, m, hoje);
      return {
        nome: m.nome,
        alvo: r2(m.alvo),
        guardado: p.guardado,
        falta: p.falta,
        percentual: Math.floor(p.pct),
        prazo: m.prazo,
        situacao: STATUS_TEXTO[p.status],
        origemDoValor: vinculoNome(s, m)
          ? `saldo de ${vinculoNome(s, m)}`
          : "aportes registrados à mão",
        ...(p.porMes != null ? { guardarPorMes: p.porMes } : {}),
        ...(p.ritmo != null ? { mediaRecentePorMes: p.ritmo } : {}),
        ...(p.noMes != null ? { guardadoNoMes: p.noMes } : {}),
        ...(p.previsao ? { chegaNoAlvoEm: p.previsao } : {}),
      };
    }),
    planoDoMes: plano && {
      mesesUsadosNaMedia: plano.mesesBase,
      rendaMedia: plano.renda,
      cobrancasFixas: plano.totalFixos,
      principaisFixas: plano.fixos.slice(0, 8),
      parcelasDoMes: plano.totalParcelas,
      diaADiaMedio: plano.variaveis,
      metasPorMes: plano.totalMetas,
      sobraPrevista: plano.sobra,
    },
  };
}

/** Datas que o usuário tem lançamentos, para a IA saber o alcance dos dados. */
export function alcance(s: DataState) {
  if (!s.lancamentos.length) return null;
  let de = s.lancamentos[0].data,
    ate = de;
  for (const t of s.lancamentos) {
    if (t.data < de) de = t.data;
    if (t.data > ate) ate = t.data;
  }
  return { de, ate };
}
