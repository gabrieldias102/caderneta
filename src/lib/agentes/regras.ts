/**
 * O que cada agente procura nos dados. Funções puras: recebem o estado e a
 * data de hoje e devolvem os avisos candidatos. Cada aviso tem uma `chave`
 * estável; o servidor só grava (e manda por e-mail) os que ainda não existem,
 * então rodar de novo não repete aviso.
 */
import { catNome, diasAte, kindOf, totais } from "../derive";
import { addDays, addMonths, brl, fmtD, monLabel, monthOf } from "../format";
import { chave as normalizar } from "../import/normalize";
import { progressoMeta } from "../metas";
import type { DataState, ISODate, Lancamento } from "../types";
import type { TipoAgenteId } from "./catalogo";

export interface AvisoCandidato {
  chave: string;
  titulo: string;
  texto: string;
  href: string;
}

const despesas = (s: DataState) =>
  s.lancamentos.filter((t) => kindOf(t) === "expense");

/* ── Orçamento ───────────────────────────────────────────────────────────── */

export function orcamento(
  s: DataState,
  hoje: ISODate,
  { pct }: Record<string, number>,
): AvisoCandidato[] {
  const ym = monthOf(hoje);
  const { porCat } = totais(
    s.lancamentos.filter((t) => monthOf(t.data) === ym),
  );
  const out: AvisoCandidato[] = [];
  for (const [id, limite] of Object.entries(s.orcamentos)) {
    if (!(limite > 0)) continue;
    const gasto = porCat[id] ?? 0;
    const r = gasto / limite;
    const nome = catNome(s, id);
    if (r >= 1)
      out.push({
        chave: `orcamento:${ym}:${id}:estourou`,
        titulo: `Orçamento de ${nome} estourado`,
        texto: `Você gastou ${brl(gasto)} de ${brl(limite)} em ${nome} neste mês (${Math.round(r * 100)}%).`,
        href: "/orcamentos",
      });
    else if (r * 100 >= pct)
      out.push({
        chave: `orcamento:${ym}:${id}:parte`,
        titulo: `${Math.round(r * 100)}% do orçamento de ${nome}`,
        texto: `Você já gastou ${brl(gasto)} de ${brl(limite)} em ${nome}. Restam ${brl(limite - gasto)} para o mês.`,
        href: "/orcamentos",
      });
  }
  return out;
}

/* ── Fatura ──────────────────────────────────────────────────────────────── */

export function fatura(
  s: DataState,
  hoje: ISODate,
  { dias }: Record<string, number>,
): AvisoCandidato[] {
  return s.contas
    .filter(
      (c) => c.tipo === "cartao" && c.vencimento && (c.faturaAtual ?? 0) > 0,
    )
    .flatMap((c) => {
      const d = diasAte(c, hoje);
      if (d < 0 || d > dias) return [];
      const quando = d === 0 ? "hoje" : d === 1 ? "amanhã" : `em ${d} dias`;
      return [
        {
          chave: `fatura:${c.id}:${c.vencimento}`,
          titulo: `Fatura do ${c.nome} vence ${quando}`,
          texto: `${brl(c.faturaAtual ?? 0)} com vencimento em ${fmtD(c.vencimento!)}.`,
          href: "/contas",
        },
      ];
    });
}

/* ── Gasto fora do padrão ────────────────────────────────────────────────── */

const mediana = (v: number[]) => {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Olha os últimos 7 dias: despesas a partir de `valor`, ou 3× acima da mediana da categoria. */
export function gastoAlto(
  s: DataState,
  hoje: ISODate,
  { valor }: Record<string, number>,
): AvisoCandidato[] {
  const desde = addDays(hoje, -7);
  const todas = despesas(s);
  const out: (AvisoCandidato & { v: number })[] = [];
  for (const t of todas) {
    if (t.data < desde || t.data > hoje) continue;
    const v = -t.valor;
    let motivo: string | undefined;
    if (v >= valor) motivo = `a partir de ${brl(valor)}, como você pediu`;
    else if (t.categoriaId && v >= 100) {
      const historico = todas
        .filter(
          (x) =>
            x.categoriaId === t.categoriaId &&
            x.id !== t.id &&
            x.data < t.data &&
            x.data >= addDays(t.data, -90),
        )
        .map((x) => -x.valor);
      if (historico.length >= 5) {
        const m = mediana(historico);
        if (m > 0 && v >= 3 * m)
          motivo = `${Math.round(v / m)}× o gasto típico em ${catNome(s, t.categoriaId)} (${brl(m)})`;
      }
    }
    if (motivo)
      out.push({
        v,
        chave: `gasto:${t.id}`,
        titulo: `Gasto de ${brl(v)} em ${t.descricao || t.estabelecimento}`,
        texto: `Em ${fmtD(t.data)}: ${motivo}.`,
        href: "/lancamentos",
      });
  }
  // Os maiores primeiro, e no máximo 5 por vez.
  return out
    .sort((a, b) => b.v - a.v)
    .slice(0, 5)
    .map(({ v: _v, ...a }) => a);
}

/* ── Assinaturas ─────────────────────────────────────────────────────────── */

const chaveDe = (t: Lancamento) =>
  normalizar(t.estabelecimento || t.descricao || t.descricaoOriginal);

/**
 * Cobrança recorrente = o mesmo estabelecimento em três meses seguidos, com
 * valores parecidos (±20%). Parcelas, transferências e Pix para pessoas não contam.
 */
export function assinaturas(s: DataState, hoje: ISODate): AvisoCandidato[] {
  const atual = monthOf(hoje);
  const temDados = (ym: string) =>
    s.lancamentos.some((t) => monthOf(t.data) === ym);
  const porLoja = new Map<string, Map<string, number>>();
  const nomes = new Map<string, string>();
  for (const t of despesas(s)) {
    if (t.parcela || t.pix?.pessoaFisica) continue;
    const k = chaveDe(t);
    if (!k) continue;
    const m = porLoja.get(k) ?? new Map<string, number>();
    const ym = monthOf(t.data);
    m.set(ym, (m.get(ym) ?? 0) - t.valor);
    porLoja.set(k, m);
    nomes.set(k, t.estabelecimento || t.descricao);
  }

  const out: AvisoCandidato[] = [];
  for (const [k, meses] of porLoja) {
    // O mês mais recente com cobrança precisa ser este ou o anterior.
    const ultimo = [...meses.keys()].sort().at(-1)!;
    if (ultimo < addMonths(atual, -1)) continue;
    const m0 = meses.get(ultimo)!;
    const m1 = meses.get(addMonths(ultimo, -1));
    const m2 = meses.get(addMonths(ultimo, -2));
    if (m1 == null || m2 == null) continue;
    const parecido = (a: number, b: number) => Math.abs(a - b) <= 0.2 * b;
    if (!parecido(m1, m2)) continue;
    const nome = nomes.get(k)!;
    const antes = addMonths(ultimo, -3);
    if (!meses.has(antes) && temDados(antes) && parecido(m0, m1))
      out.push({
        chave: `assinatura:nova:${k}`,
        titulo: `Nova cobrança mensal: ${nome}`,
        texto: `Apareceu nos últimos três meses, cerca de ${brl(m0)} por mês. Se não reconhece, vale conferir.`,
        href: "/lancamentos",
      });
    else if (m0 > m1 * 1.05 && m0 - m1 >= 1 && m0 <= m1 * 2)
      out.push({
        chave: `assinatura:aumento:${k}:${ultimo}`,
        titulo: `${nome} ficou mais cara`,
        texto: `Passou de ${brl(m1)} para ${brl(m0)} em ${monLabel(ultimo, true)} (+${Math.round((m0 / m1 - 1) * 100)}%).`,
        href: "/lancamentos",
      });
  }
  return out;
}

/* ── Saldo baixo ─────────────────────────────────────────────────────────── */

export function saldoBaixo(
  s: DataState,
  hoje: ISODate,
  { valor }: Record<string, number>,
): AvisoCandidato[] {
  return s.contas
    .filter((c) => c.tipo === "conta" && c.saldo != null && c.saldo < valor)
    .map((c) => ({
      // No máximo um aviso por conta por mês.
      chave: `saldo:${c.id}:${monthOf(hoje)}`,
      titulo: `Saldo baixo no ${c.nome}`,
      texto: `O saldo está em ${brl(c.saldo!)}, abaixo dos ${brl(valor)} que você definiu.`,
      href: "/contas",
    }));
}

/* ── Resumo semanal (os números; o texto vem do servidor) ─────────────────── */

const diaDaSemana = (d: ISODate) => new Date(`${d}T12:00:00Z`).getUTCDay();

/** Segunda-feira da semana de `d`. */
export const segundaDe = (d: ISODate) =>
  addDays(d, -((diaDaSemana(d) + 6) % 7));

export interface NumerosSemana {
  de: ISODate;
  ate: ISODate;
  receitas: number;
  despesas: number;
  /**
   * Média de despesas das 4 semanas anteriores; null quando menos de 3 delas
   * têm movimento (comparar com semanas vazias daria números sem sentido).
   */
  mediaAnterior: number | null;
  categorias: { nome: string; valor: number }[];
  maiores: { descricao: string; valor: number }[];
}

/** Números da semana passada (segunda a domingo), ou null se não houver movimento. */
export function numerosSemana(
  s: DataState,
  hoje: ISODate,
): NumerosSemana | null {
  const de = addDays(segundaDe(hoje), -7);
  const ate = addDays(de, 6);
  const da = (a: ISODate, b: ISODate) =>
    s.lancamentos.filter((t) => t.data >= a && t.data <= b);
  const semana = da(de, ate);
  if (!semana.length) return null;
  const { rec, desp, porCat } = totais(semana);
  const anteriores = [1, 2, 3, 4].map((k) =>
    da(addDays(de, -7 * k), addDays(ate, -7 * k)),
  );
  const comDados = anteriores.filter((x) => x.length).length;
  return {
    de,
    ate,
    receitas: rec,
    despesas: desp,
    mediaAnterior:
      comDados >= 3
        ? anteriores.reduce((a, x) => a + totais(x).desp, 0) / 4
        : null,
    categorias: Object.entries(porCat)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, v]) => ({ nome: catNome(s, id), valor: v })),
    maiores: semana
      .filter((t) => kindOf(t) === "expense")
      .sort((a, b) => a.valor - b.valor)
      .slice(0, 3)
      .map((t) => ({
        descricao: t.descricao || t.estabelecimento,
        valor: -t.valor,
      })),
  };
}

/** Texto do resumo sem IA (usado quando a IA não está disponível). */
export function textoSemana(n: NumerosSemana): string {
  const comp = n.mediaAnterior
    ? n.despesas > n.mediaAnterior * 1.1
      ? `, ${Math.round((n.despesas / n.mediaAnterior - 1) * 100)}% acima da média das últimas semanas`
      : n.despesas < n.mediaAnterior * 0.9
        ? `, ${Math.round((1 - n.despesas / n.mediaAnterior) * 100)}% abaixo da média das últimas semanas`
        : ", perto da média das últimas semanas"
    : "";
  const cat = n.categorias[0]
    ? ` O maior gasto foi com ${n.categorias[0].nome} (${brl(n.categorias[0].valor)}).`
    : "";
  const rec = n.receitas ? ` Entraram ${brl(n.receitas)}.` : "";
  return `Você gastou ${brl(n.despesas)} entre ${fmtD(n.de)} e ${fmtD(n.ate)}${comp}.${cat}${rec}`;
}

/* ── Metas ───────────────────────────────────────────────────────────────── */

export function metas(
  s: DataState,
  hoje: ISODate,
  { dia }: Record<string, number>,
): AvisoCandidato[] {
  const ym = monthOf(hoje);
  const out: AvisoCandidato[] = [];
  for (const m of s.metas) {
    const p = progressoMeta(s, m, hoje);
    if (p.status === "concluida")
      out.push({
        chave: `meta:${m.id}:concluida`,
        titulo: `Meta concluída: ${m.nome}`,
        texto: `Você juntou ${brl(p.guardado)} e chegou no alvo de ${brl(m.alvo)}. Parabéns!`,
        href: "/metas",
      });
    else if (p.status === "vencida")
      out.push({
        chave: `meta:${m.id}:vencida:${m.prazo}`,
        titulo: `O prazo da meta ${m.nome} passou`,
        texto: `Faltaram ${brl(p.falta)} para o alvo de ${brl(m.alvo)}. Escolha um novo prazo para recalcular quanto guardar por mês.`,
        href: "/metas",
      });
    else if (
      Number(hoje.slice(8, 10)) >= dia &&
      p.porMes &&
      p.noMes != null &&
      p.noMes < p.porMes * 0.95
    )
      out.push({
        chave: `meta:${ym}:${m.id}:lembrete`,
        titulo: `Faltam ${brl(p.porMes - p.noMes)} para a meta ${m.nome} este mês`,
        texto: `Para chegar em ${brl(m.alvo)} até ${monLabel(monthOf(m.prazo!), true)}, o plano é guardar ${brl(p.porMes)} por mês. Este mês entraram ${brl(p.noMes)}.`,
        href: "/metas",
      });
  }
  return out;
}

/* ── Despacho ────────────────────────────────────────────────────────────── */

/** Avisos de um agente síncrono. O resumo semanal é tratado à parte (usa IA). */
export function avaliar(
  tipo: Exclude<TipoAgenteId, "resumo_semanal">,
  params: Record<string, number>,
  s: DataState,
  hoje: ISODate,
): AvisoCandidato[] {
  switch (tipo) {
    case "orcamento":
      return orcamento(s, hoje, params);
    case "fatura":
      return fatura(s, hoje, params);
    case "gasto_alto":
      return gastoAlto(s, hoje, params);
    case "assinaturas":
      return assinaturas(s, hoje);
    case "saldo_baixo":
      return saldoBaixo(s, hoje, params);
    case "metas":
      return metas(s, hoje, params);
  }
}
