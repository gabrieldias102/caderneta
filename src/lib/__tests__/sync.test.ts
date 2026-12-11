import { describe, expect, it } from "vitest";
import { seedState } from "../seed";
import { aplicarRemoto, diffState, mergePayload } from "../sync";

describe("diffState", () => {
  const a = seedState();

  it("não gera nada quando o estado não muda", () => {
    expect(diffState(a, a)).toBeNull();
    expect(diffState(a, { ...a })).toBeNull();
  });

  it("envia só o lançamento alterado", () => {
    const b = {
      ...a,
      lancamentos: a.lancamentos.map((t) =>
        t.id === "2" ? { ...t, categoriaId: "presentes" } : t,
      ),
    };
    const d = diffState(a, b)!;
    expect(d.lancamentos?.upsert).toHaveLength(1);
    expect(d.lancamentos?.upsert?.[0]).toMatchObject({
      id: "2",
      categoriaId: "presentes",
    });
    expect(Object.keys(d)).toEqual(["lancamentos"]);
  });

  it("detecta inclusão, exclusão e ordem de categorias", () => {
    const b = {
      ...a,
      categorias: [...a.categorias.slice(1), { id: "pets", nome: "Pets" }],
    };
    const d = diffState(a, b)!;
    expect(d.categorias?.delete).toEqual(["mercado"]);
    expect(d.categorias?.upsert?.find((c) => c.id === "pets")).toMatchObject({
      ordem: b.categorias.length - 1,
    });
  });

  it("orçamento zerado vira exclusão", () => {
    const b = { ...a, orcamentos: { ...a.orcamentos, casa: 0, lazer: 450 } };
    expect(diffState(a, b)!.orcamentos).toEqual({
      upsert: [{ categoriaId: "lazer", limite: 450 }],
      delete: ["casa"],
    });
  });

  it("perfil: prefs e remoção do grupo", () => {
    const b = { ...a, prefs: { ...a.prefs, thr: 90 }, grupo: undefined };
    expect(diffState(a, b)!.perfil).toEqual({
      prefs: b.prefs,
      grupoRemovido: true,
    });
  });
});

describe("mergePayload", () => {
  it("o mais novo vence e exclusão cancela upsert", () => {
    const t1 = { ...seedState().lancamentos[0] };
    const m = mergePayload(
      {
        lancamentos: { upsert: [{ ...t1, descricao: "A" }] },
        perfil: { nome: "X" },
      },
      {
        lancamentos: { upsert: [{ ...t1, descricao: "B" }] },
        perfil: { prefs: seedState().prefs },
      },
    );
    expect(m.lancamentos?.upsert?.map((x) => x.descricao)).toEqual(["B"]);
    expect(m.perfil).toMatchObject({ nome: "X" });
    const m2 = mergePayload(m, { lancamentos: { delete: [t1.id] } });
    expect(m2.lancamentos).toEqual({ upsert: [], delete: [t1.id] });
  });
});

describe("aplicarRemoto", () => {
  const base = seedState();
  const l0 = base.lancamentos[0];

  it("atualiza, inclui e exclui lançamentos vindos do servidor", () => {
    const alterado = { ...l0, descricao: "Editado no celular" };
    const novo = { ...l0, id: "novo-remoto", data: "2099-01-01" };
    const excluido = base.lancamentos[1].id;
    const r = aplicarRemoto(
      base,
      {
        rev: 5,
        lancamentos: [alterado, novo],
        exclusoes: { lancamentos: [excluido] },
      },
      null,
    );
    expect(r.lancamentos.find((t) => t.id === l0.id)).toBe(alterado);
    expect(r.lancamentos[0]).toBe(novo); // data mais recente vai para o topo
    expect(r.lancamentos.some((t) => t.id === excluido)).toBe(false);
    expect(r.lancamentos).toHaveLength(base.lancamentos.length);
  });

  it("alteração local pendente vence a do servidor", () => {
    const local = { ...l0, descricao: "Local" };
    const s = {
      ...base,
      lancamentos: base.lancamentos.map((t) => (t.id === l0.id ? local : t)),
    };
    const pend = diffState(base, s);
    const r = aplicarRemoto(
      s,
      {
        rev: 6,
        lancamentos: [{ ...l0, descricao: "Remoto" }],
        exclusoes: { lancamentos: [l0.id] },
      },
      pend,
    );
    expect(r.lancamentos.find((t) => t.id === l0.id)).toBe(local);
  });

  it("aplicado ao estado e à base, não gera nada para reenviar", () => {
    const alt = {
      rev: 7,
      lancamentos: [{ ...l0, valor: -1 }],
      categorias: [{ id: "pets", nome: "Pets", ordem: 2 }],
      orcamentos: [{ categoriaId: "pets", limite: 100 }],
      exclusoes: { regras: [base.regras[0].id] },
      perfil: {
        nome: "Outro nome",
        prefs: { ...base.prefs, thr: 70 },
        grupo: null,
        resumoIA: null,
      },
    };
    const a = aplicarRemoto(base, alt, null);
    const b = aplicarRemoto(base, alt, null);
    expect(diffState(a, b)).toBeNull();
    expect(a.categorias[2]).toEqual({ id: "pets", nome: "Pets" });
    expect(a.orcamentos.pets).toBe(100);
    expect(a.nome).toBe("Outro nome");
    expect(a.grupo).toBeUndefined();
    expect(a.regras.some((r) => r.id === base.regras[0].id)).toBe(false);
  });

  it("move categoria para a posição do servidor", () => {
    const [c0] = base.categorias;
    const r = aplicarRemoto(
      base,
      { rev: 8, categorias: [{ ...c0, ordem: 3 }] },
      null,
    );
    expect(r.categorias[3].id).toBe(c0.id);
    expect(r.categorias).toHaveLength(base.categorias.length);
  });
});

describe("metas no sync", () => {
  it("manda só a meta alterada e aplica a que vem do servidor", () => {
    const a = seedState();
    const [reserva, chile] = a.metas;
    const comAporte = {
      ...chile,
      aportes: [...chile.aportes, { id: "x", data: "2026-09-20", valor: 100 }],
    };
    const b = { ...a, metas: [reserva, comAporte] };
    expect(diffState(a, b)).toEqual({ metas: { upsert: [comAporte] } });

    const nova = { ...chile, id: "meta-nova", criadaEm: "2026-09-21" };
    const r = aplicarRemoto(a, { rev: 2, metas: [nova] }, null);
    expect(r.metas.map((m) => m.id)).toEqual([
      "meta-reserva",
      "meta-chile",
      "meta-nova",
    ]);
    const sem = aplicarRemoto(
      a,
      { rev: 3, exclusoes: { metas: ["meta-chile"] } },
      null,
    );
    expect(sem.metas.map((m) => m.id)).toEqual(["meta-reserva"]);
  });
});
