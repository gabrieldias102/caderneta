import { kindOf } from "./derive";
import { addMonths, monthOf } from "./format";
import type { DataState, ISODate, Lancamento, Meta } from "./types";

const centavos = (v: number) => Math.round(v * 100) / 100;

/** Meses entre dois "AAAA-MM" (b − a). */
export const mesesEntre = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
  Number(b.slice(5, 7)) -
  Number(a.slice(5, 7));

/** Último dia do mês "AAAA-MM", como data. */
export function fimDoMes(ym: string): ISODate {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(d).padStart(2, "0")}`;
}

/** Quanto já está guardado: saldo do que está vinculado ou soma dos aportes. */
export function guardadoDe(s: DataState, m: Meta): number {
  if (m.vinculo?.tipo === "conta") {
    const c = s.contas.find((x) => x.id === m.vinculo!.id);
    if (c && c.tipo === "conta") return centavos(c.saldo ?? 0);
  }
  if (m.vinculo?.tipo === "investimento") {
    const i = s.investimentos?.find((x) => x.id === m.vinculo!.id);
    if (i) return centavos(i.saldo);
  }
  return centavos(m.aportes.reduce((a, x) => a + x.valor, 0));
}

/** Nome do que está vinculado, ou undefined se não houver (ou sumiu). */
export function vinculoNome(s: DataState, m: Meta): string | undefined {
  if (m.vinculo?.tipo === "conta")
    return s.contas.find((x) => x.id === m.vinculo!.id)?.nome;
  if (m.vinculo?.tipo === "investimento")
    return s.investimentos?.find((x) => x.id === m.vinculo!.id)?.nome;
}

export type StatusMeta =
  /** Chegou no alvo. */
  | "concluida"
  /** O prazo passou sem chegar no alvo. */
  | "vencida"
  /** O que entrou nos últimos meses dá para chegar no prazo. */
  | "no_ritmo"
  /** No ritmo atual, não chega no prazo. */
  | "atrasada"
  /** Tem prazo, mas ainda não há ritmo para comparar (vínculo ou meta nova). */
  | "em_andamento"
  /** Sem prazo. */
  | "sem_prazo";

export interface ProgressoMeta {
  guardado: number;
  falta: number;
  /** 0–100 */
  pct: number;
  /** Meses que faltam até o prazo, contando o atual (mínimo 1). */
  meses?: number;
  /** Quanto guardar por mês para chegar no prazo (contando do começo do mês). */
  porMes?: number;
  /** Média por mês dos aportes nos últimos 3 meses (só sem vínculo). */
  ritmo?: number;
  /** Quanto entrou no mês atual (só sem vínculo). */
  noMes?: number;
  /** "AAAA-MM" em que chega no alvo, no ritmo atual. */
  previsao?: string;
  status: StatusMeta;
}

export function progressoMeta(
  s: DataState,
  m: Meta,
  hoje: ISODate,
): ProgressoMeta {
  const guardado = guardadoDe(s, m);
  const falta = centavos(Math.max(0, m.alvo - guardado));
  const pct = Math.min(100, Math.max(0, (guardado / m.alvo) * 100));
  const ym = monthOf(hoje);
  const out: ProgressoMeta = { guardado, falta, pct, status: "sem_prazo" };

  // Ritmo: só faz sentido quando o valor vem dos aportes.
  if (!vinculoNome(s, m)) {
    // O valor inicial (já guardado ao criar) não é ritmo de ninguém.
    const aportes = m.aportes.filter((a) => !a.inicial);
    out.noMes = centavos(
      aportes
        .filter((a) => monthOf(a.data) === ym)
        .reduce((x, a) => x + a.valor, 0),
    );
    // Média dos últimos 3 meses completos e do atual, desde que a meta existe.
    const inicio = addMonths(ym, -3);
    const desde = monthOf(m.criadaEm) > inicio ? monthOf(m.criadaEm) : inicio;
    const n = mesesEntre(desde, ym) + 1;
    const soma = aportes
      .filter((a) => monthOf(a.data) >= desde && monthOf(a.data) <= ym)
      .reduce((x, a) => x + a.valor, 0);
    // Uma meta criada este mês ainda não tem ritmo.
    if (n >= 2 || soma > 0) out.ritmo = centavos(soma / n);
  }

  if (falta <= 0) return { ...out, status: "concluida" };
  if (out.ritmo && out.ritmo > 0)
    out.previsao = addMonths(ym, Math.ceil(falta / out.ritmo));

  if (!m.prazo) return out;
  if (m.prazo < hoje) return { ...out, status: "vencida" };
  const meses = Math.max(1, mesesEntre(ym, monthOf(m.prazo)) + 1);
  out.meses = meses;
  // A conta do mês usa o que faltava no começo dele: guardar este mês não
  // diminui a parcela deste mês, só a dos próximos.
  out.porMes = centavos((falta + Math.max(0, out.noMes ?? 0)) / meses);
  if (out.ritmo == null) return { ...out, status: "em_andamento" };
  return {
    ...out,
    status: out.ritmo >= out.porMes * 0.95 ? "no_ritmo" : "atrasada",
  };
}

/* ── Plano do mês ────────────────────────────────────────────────────────── */

const chaveLoja = (t: Lancamento) =>
  (t.estabelecimento || t.descricao).trim().toLowerCase();

export interface ItemPlano {
  nome: string;
  valor: number;
}

export interface PlanoMes {
  /** Meses completos usados nas médias (até 3). */
  mesesBase: number;
  renda: number;
  /** Cobranças que se repetiram nos últimos 3 meses com valor parecido. */
  fixos: ItemPlano[];
  totalFixos: number;
  /** Parcelas de compras que ainda vão cair neste mês. */
  parcelas: ItemPlano[];
  totalParcelas: number;
  /** Média do resto das despesas (o dia a dia). */
  variaveis: number;
  /** O que as metas com prazo pedem por mês. */
  metas: ItemPlano[];
  totalMetas: number;
  sobra: number;
}

/**
 * Plano do mês a partir do histórico: quanto costuma entrar, o que já está
 * comprometido (cobranças fixas e parcelas), o dia a dia e o que as metas
 * pedem. Null quando ainda não há um mês completo de dados.
 */
export function planoDoMes(s: DataState, hoje: ISODate): PlanoMes | null {
  const ym = monthOf(hoje);
  const comDados = new Set(s.lancamentos.map((t) => monthOf(t.data)));
  const base = [1, 2, 3]
    .map((n) => addMonths(ym, -n))
    .filter((m) => comDados.has(m));
  if (!base.length) return null;
  const naBase = (t: Lancamento) => base.includes(monthOf(t.data));

  let renda = 0;
  let despesas = 0;
  const porLoja = new Map<string, Map<string, number>>();
  const nomes = new Map<string, string>();
  for (const t of s.lancamentos) {
    if (!naBase(t)) continue;
    const k = kindOf(t);
    if (k === "income") renda += t.valor;
    if (k !== "expense") continue;
    despesas -= t.valor;
    if (t.parcela || t.pix?.pessoaFisica) continue;
    const loja = chaveLoja(t);
    if (!loja) continue;
    const m = porLoja.get(loja) ?? new Map<string, number>();
    m.set(monthOf(t.data), (m.get(monthOf(t.data)) ?? 0) - t.valor);
    porLoja.set(loja, m);
    nomes.set(loja, t.estabelecimento || t.descricao);
  }

  // Fixos: cobrados em todos os meses da base (pelo menos 2), com valor parecido.
  const fixos: ItemPlano[] = [];
  let fixosNaBase = 0;
  if (base.length >= 2)
    for (const [loja, meses] of porLoja) {
      if (meses.size !== base.length) continue;
      const vals = [...meses.values()];
      const media = vals.reduce((a, v) => a + v, 0) / vals.length;
      if (vals.some((v) => Math.abs(v - media) > 0.2 * media)) continue;
      fixos.push({ nome: nomes.get(loja)!, valor: centavos(media) });
      fixosNaBase += vals.reduce((a, v) => a + v, 0);
    }
  fixos.sort((a, b) => b.valor - a.valor);

  // Parcelas: a última parcela vista de cada compra que ainda não acabou.
  const ultimas = new Map<string, Lancamento>();
  for (const t of s.lancamentos) {
    if (!t.parcela || kindOf(t) !== "expense") continue;
    if (monthOf(t.data) < addMonths(ym, -1)) continue;
    const k = `${chaveLoja(t)}|${t.parcela.total}|${Math.round(t.valor * 100)}`;
    const atual = ultimas.get(k);
    if (!atual || t.parcela.atual > atual.parcela!.atual) ultimas.set(k, t);
  }
  const parcelas: ItemPlano[] = [];
  let parcelasNaBase = 0;
  for (const t of s.lancamentos)
    if (t.parcela && kindOf(t) === "expense" && naBase(t))
      parcelasNaBase -= t.valor;
  for (const t of ultimas.values()) {
    // Já caiu neste mês ou ainda vai cair (sobrou parcela depois da do mês passado).
    const vaiCair =
      monthOf(t.data) === ym || t.parcela!.atual < t.parcela!.total;
    if (vaiCair)
      parcelas.push({
        nome: `${t.estabelecimento || t.descricao} (${
          monthOf(t.data) === ym ? t.parcela!.atual : t.parcela!.atual + 1
        }/${t.parcela!.total})`,
        valor: centavos(-t.valor),
      });
  }
  parcelas.sort((a, b) => b.valor - a.valor);

  const n = base.length;
  const variaveis = centavos(
    Math.max(0, despesas - fixosNaBase - parcelasNaBase) / n,
  );
  const metas: ItemPlano[] = [];
  for (const m of s.metas) {
    const p = progressoMeta(s, m, hoje);
    if (p.porMes && p.status !== "concluida" && p.status !== "vencida")
      metas.push({ nome: m.nome, valor: p.porMes });
  }

  const soma = (xs: ItemPlano[]) =>
    centavos(xs.reduce((a, x) => a + x.valor, 0));
  const totalFixos = soma(fixos);
  const totalParcelas = soma(parcelas);
  const totalMetas = soma(metas);
  const rendaMedia = centavos(renda / n);
  return {
    mesesBase: n,
    renda: rendaMedia,
    fixos,
    totalFixos,
    parcelas,
    totalParcelas,
    variaveis,
    metas,
    totalMetas,
    sobra: centavos(
      rendaMedia - totalFixos - totalParcelas - variaveis - totalMetas,
    ),
  };
}
