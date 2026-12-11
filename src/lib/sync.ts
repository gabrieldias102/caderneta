import type {
  Alteracoes,
  Categoria,
  Conta,
  DataState,
  Importacao,
  Lancamento,
  Meta,
  Regra,
} from "./types";

/**
 * Protocolo de sincronização: o cliente altera o estado localmente (otimista)
 * e manda só o que mudou, coleção por coleção.
 */
export interface Ops<T> {
  upsert?: T[];
  delete?: string[];
}

export interface SyncPayload {
  lancamentos?: Ops<Lancamento>;
  categorias?: Ops<Categoria & { ordem?: number }>;
  contas?: Ops<Conta & { ordem?: number }>;
  regras?: Ops<Regra>;
  importacoes?: Ops<Importacao>;
  orcamentos?: Ops<{ categoriaId: string; limite: number }>;
  metas?: Ops<Meta>;
  perfil?: Partial<Pick<DataState, "nome" | "prefs" | "grupo" | "resumoIA">> & {
    grupoRemovido?: boolean;
  };
}

function diffById<T extends { id: string }>(
  a: T[],
  b: T[],
  withOrder = false,
): Ops<T & { ordem?: number }> | undefined {
  const before = new Map(a.map((x, i) => [x.id, { x, i }]));
  const after = new Set<string>();
  const upsert: (T & { ordem?: number })[] = [];
  b.forEach((x, i) => {
    after.add(x.id);
    const old = before.get(x.id);
    // Atualizações são imutáveis: objeto igual por referência = não mudou.
    if (!old || old.x !== x || (withOrder && old.i !== i))
      upsert.push(withOrder ? { ...x, ordem: i } : x);
  });
  const del = a.filter((x) => !after.has(x.id)).map((x) => x.id);
  if (!upsert.length && !del.length) return undefined;
  return {
    ...(upsert.length ? { upsert } : {}),
    ...(del.length ? { delete: del } : {}),
  };
}

export function diffState(a: DataState, b: DataState): SyncPayload | null {
  const p: SyncPayload = {};
  if (a.lancamentos !== b.lancamentos) {
    const d = diffById(a.lancamentos, b.lancamentos);
    if (d) p.lancamentos = d;
  }
  if (a.categorias !== b.categorias) {
    const d = diffById(a.categorias, b.categorias, true);
    if (d) p.categorias = d;
  }
  if (a.contas !== b.contas) {
    const d = diffById(a.contas, b.contas, true);
    if (d) p.contas = d;
  }
  if (a.regras !== b.regras) {
    const d = diffById(a.regras, b.regras);
    if (d) p.regras = d;
  }
  if (a.importacoes !== b.importacoes) {
    const d = diffById(a.importacoes, b.importacoes);
    if (d) p.importacoes = d;
  }
  if (a.metas !== b.metas) {
    const d = diffById(a.metas, b.metas);
    if (d) p.metas = d;
  }
  if (a.orcamentos !== b.orcamentos) {
    const upsert = Object.entries(b.orcamentos)
      .filter(([k, v]) => v > 0 && a.orcamentos[k] !== v)
      .map(([categoriaId, limite]) => ({ categoriaId, limite }));
    const del = Object.keys(a.orcamentos).filter(
      (k) => a.orcamentos[k] > 0 && !(b.orcamentos[k] > 0),
    );
    if (upsert.length || del.length)
      p.orcamentos = {
        ...(upsert.length ? { upsert } : {}),
        ...(del.length ? { delete: del } : {}),
      };
  }
  const perfil: NonNullable<SyncPayload["perfil"]> = {};
  if (a.nome !== b.nome) perfil.nome = b.nome;
  if (a.prefs !== b.prefs) perfil.prefs = b.prefs;
  if (a.grupo !== b.grupo) {
    if (b.grupo) perfil.grupo = b.grupo;
    else perfil.grupoRemovido = true;
  }
  if (a.resumoIA !== b.resumoIA && b.resumoIA) perfil.resumoIA = b.resumoIA;
  if (Object.keys(perfil).length) p.perfil = perfil;
  return Object.keys(p).length ? p : null;
}

/** Junta dois lotes pendentes (o mais novo vence). */
export function mergePayload(a: SyncPayload, b: SyncPayload): SyncPayload {
  const out: SyncPayload = { ...a };
  for (const key of [
    "lancamentos",
    "categorias",
    "contas",
    "regras",
    "importacoes",
    "orcamentos",
    "metas",
  ] as const) {
    const x = a[key] as Ops<{ id?: string; categoriaId?: string }> | undefined;
    const y = b[key] as Ops<{ id?: string; categoriaId?: string }> | undefined;
    if (!y) continue;
    if (!x) {
      (out as Record<string, unknown>)[key] = y;
      continue;
    }
    const k = (v: { id?: string; categoriaId?: string }) =>
      v.id ?? v.categoriaId!;
    const up = new Map((x.upsert ?? []).map((v) => [k(v), v]));
    const del = new Set(x.delete ?? []);
    for (const v of y.upsert ?? []) {
      up.set(k(v), v);
      del.delete(k(v));
    }
    for (const id of y.delete ?? []) {
      up.delete(id);
      del.add(id);
    }
    (out as Record<string, unknown>)[key] = {
      upsert: [...up.values()],
      delete: [...del],
    };
  }
  if (b.perfil) out.perfil = { ...a.perfil, ...b.perfil };
  return out;
}

/* ── Alterações vindas do servidor ───────────────────────────────────────── */

const SO_SERVIDOR = ["conexoes", "investimentos", "agentes", "avisos"] as const;

/** Ids com alteração local ainda não confirmada pelo servidor, por coleção. */
function idsLocais(
  p: SyncPayload | null | undefined,
  key: keyof SyncPayload | (typeof SO_SERVIDOR)[number],
) {
  // Estas coleções só mudam no servidor: nada local para preservar.
  if ((SO_SERVIDOR as readonly string[]).includes(key))
    return new Set<string>();
  const ops = p?.[key as keyof SyncPayload] as
    Ops<{ id?: string; categoriaId?: string }> | undefined;
  const out = new Set<string>(ops?.delete ?? []);
  for (const v of ops?.upsert ?? []) out.add(v.id ?? v.categoriaId!);
  return out;
}

/** Mesmo objeto de entrada → mesmo objeto de saída (estado e base precisam compartilhar referências). */
const cacheSemOrdem = new WeakMap<object, object>();
function semOrdem<T extends { ordem?: number }>(v: T): Omit<T, "ordem"> {
  let x = cacheSemOrdem.get(v);
  if (!x) {
    const { ordem: _o, ...resto } = v;
    cacheSemOrdem.set(v, (x = resto));
  }
  return x as Omit<T, "ordem">;
}

/**
 * Aplica num estado o que mudou no servidor. O que tem alteração local
 * pendente (`locais`) fica como está: a versão local vai subir em seguida e
 * vence. Os objetos que entram são os mesmos de `a` (não cópias): aplicado ao
 * estado e à base da sincronização, não gera diferença a reenviar.
 */
export function aplicarRemoto(
  s: DataState,
  a: Alteracoes,
  locais: SyncPayload | null,
): DataState {
  const out: DataState = { ...s };

  const lista = <T extends { id: string }>(
    key:
      | "lancamentos"
      | "categorias"
      | "contas"
      | "regras"
      | "importacoes"
      | "metas"
      | (typeof SO_SERVIDOR)[number],
    atual: T[],
    vindos: (T & { ordem?: number })[] | undefined,
    ordenar: "ordem" | ((x: T, y: T) => number),
  ): T[] => {
    const excl = a.exclusoes?.[key] ?? [];
    if (!vindos?.length && !excl.length) return atual;
    const pular = idsLocais(locais, key);
    const fora = new Set(excl.filter((id) => !pular.has(id)));
    let r = fora.size ? atual.filter((x) => !fora.has(x.id)) : atual.slice();
    const novos: (T & { ordem?: number })[] = [];
    for (const v of vindos ?? []) {
      if (pular.has(v.id)) continue;
      const i = r.findIndex((x) => x.id === v.id);
      if (ordenar === "ordem") {
        if (i >= 0) r.splice(i, 1);
        novos.push(v);
      } else if (i >= 0) r[i] = v;
      else r.push(v);
    }
    if (ordenar === "ordem") {
      // Volta cada um para a posição que tem no servidor.
      for (const v of novos.sort((x, y) => (x.ordem ?? 0) - (y.ordem ?? 0)))
        r.splice(Math.min(v.ordem ?? r.length, r.length), 0, semOrdem(v) as T);
    } else r = r.sort(ordenar);
    return r;
  };

  const porDataDesc = (x: { data: string }, y: { data: string }) =>
    x.data < y.data ? 1 : x.data > y.data ? -1 : 0;

  out.lancamentos = lista(
    "lancamentos",
    s.lancamentos,
    a.lancamentos,
    porDataDesc,
  );
  out.importacoes = lista(
    "importacoes",
    s.importacoes,
    a.importacoes,
    porDataDesc,
  );
  out.regras = lista("regras", s.regras, a.regras, () => 0);
  out.metas = lista("metas", s.metas, a.metas, (x, y) =>
    x.criadaEm.localeCompare(y.criadaEm),
  );
  out.categorias = lista("categorias", s.categorias, a.categorias, "ordem");
  out.contas = lista("contas", s.contas, a.contas, "ordem");
  // Só o servidor altera conexões e investimentos.
  if (a.conexoes?.length || a.exclusoes?.conexoes?.length)
    out.conexoes = lista("conexoes", s.conexoes ?? [], a.conexoes, (x, y) =>
      x.conector.localeCompare(y.conector),
    );
  if (a.investimentos?.length || a.exclusoes?.investimentos?.length)
    out.investimentos = lista(
      "investimentos",
      s.investimentos ?? [],
      a.investimentos,
      (x, y) => y.saldo - x.saldo,
    );
  if (a.agentes?.length || a.exclusoes?.agentes?.length)
    out.agentes = lista("agentes", s.agentes ?? [], a.agentes, (x, y) =>
      x.tipo.localeCompare(y.tipo),
    );
  if (a.avisos?.length || a.exclusoes?.avisos?.length)
    out.avisos = lista("avisos", s.avisos ?? [], a.avisos, (x, y) =>
      y.criadoEm.localeCompare(x.criadoEm),
    );

  const excOrc = a.exclusoes?.orcamentos ?? [];
  if (a.orcamentos?.length || excOrc.length) {
    const pular = idsLocais(locais, "orcamentos");
    const o = { ...s.orcamentos };
    for (const id of excOrc) if (!pular.has(id)) delete o[id];
    for (const v of a.orcamentos ?? [])
      if (!pular.has(v.categoriaId)) o[v.categoriaId] = v.limite;
    out.orcamentos = o;
  }

  if (a.perfil) {
    const lp = locais?.perfil ?? {};
    if (!("nome" in lp)) out.nome = a.perfil.nome;
    if (!("prefs" in lp)) out.prefs = a.perfil.prefs;
    if (!("grupo" in lp) && !lp.grupoRemovido) {
      if (a.perfil.grupo) out.grupo = a.perfil.grupo;
      else delete out.grupo;
    }
    if (!("resumoIA" in lp)) {
      if (a.perfil.resumoIA) out.resumoIA = a.perfil.resumoIA;
      else delete out.resumoIA;
    }
  }
  return out;
}

/** true se a resposta traz alguma mudança de dados. */
export const temAlteracoes = (a: Alteracoes) =>
  Object.keys(a).some((k) => k !== "rev" && k !== "reset");
