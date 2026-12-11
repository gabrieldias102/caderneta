import { describe, expect, it } from "vitest";
import { fimDoMes, mesesEntre, planoDoMes, progressoMeta } from "../metas";
import type { DataState, Lancamento, Meta } from "../types";

let n = 0;
const tx = (p: Partial<Lancamento> & { data: string; valor: number }) =>
  ({
    id: `t${n++}`,
    descricaoOriginal: "",
    descricao: p.estabelecimento ?? "",
    estabelecimento: "",
    contaId: "nu",
    origem: "manual",
    ...p,
  }) as Lancamento;

const estado = (extra: Partial<DataState> = {}): DataState => ({
  version: 1,
  nome: "Ana",
  categorias: [],
  contas: [{ id: "nu", nome: "Nubank", tipo: "conta", sub: "", saldo: 2500 }],
  lancamentos: [],
  regras: [],
  orcamentos: {},
  importacoes: [],
  metas: [],
  prefs: {} as DataState["prefs"],
  ...extra,
});

const meta = (p: Partial<Meta>): Meta => ({
  id: "m1",
  nome: "Viagem",
  alvo: 6000,
  aportes: [],
  criadaEm: "2026-06-01",
  ...p,
});

describe("datas", () => {
  it("conta meses e acha o fim do mês", () => {
    expect(mesesEntre("2026-11", "2027-02")).toBe(3);
    expect(fimDoMes("2027-02")).toBe("2027-02-28");
    expect(fimDoMes("2028-02")).toBe("2028-02-29");
  });
});

describe("progressoMeta", () => {
  const hoje = "2026-12-11";

  it("calcula quanto guardar por mês e o ritmo dos aportes", () => {
    const m = meta({
      prazo: "2027-05-31",
      aportes: [
        { id: "a", data: "2026-09-05", valor: 1000 },
        { id: "b", data: "2026-10-05", valor: 1000 },
        { id: "c", data: "2026-11-05", valor: 1000 },
      ],
    });
    const p = progressoMeta(estado(), m, hoje);
    expect(p.guardado).toBe(3000);
    expect(p.falta).toBe(3000);
    expect(p.pct).toBe(50);
    expect(p.meses).toBe(6); // dez a mai
    expect(p.porMes).toBe(500);
    expect(p.ritmo).toBe(750); // 3000 em set–dez
    expect(p.status).toBe("no_ritmo");
    expect(p.previsao).toBe("2027-04");
  });

  it("o valor do mês conta do começo do mês", () => {
    const m = meta({
      prazo: "2027-05-31",
      aportes: [
        { id: "a", data: "2026-11-05", valor: 3000 },
        { id: "b", data: "2026-12-05", valor: 600 },
      ],
    });
    const p = progressoMeta(estado(), m, hoje);
    expect(p.falta).toBe(2400);
    expect(p.porMes).toBe(500); // (2400 + 600) / 6
    expect(p.noMes).toBe(600);
  });

  it("fica atrasada quando o ritmo não chega no prazo", () => {
    const m = meta({
      prazo: "2027-01-31",
      aportes: [{ id: "a", data: "2026-10-01", valor: 400 }],
    });
    const p = progressoMeta(estado(), m, hoje);
    expect(p.porMes).toBe(2800);
    expect(p.status).toBe("atrasada");
  });

  it("usa o saldo da conta vinculada e não calcula ritmo", () => {
    const m = meta({
      prazo: "2027-12-31",
      vinculo: { tipo: "conta", id: "nu" },
    });
    const p = progressoMeta(estado(), m, hoje);
    expect(p.guardado).toBe(2500);
    expect(p.ritmo).toBeUndefined();
    expect(p.status).toBe("em_andamento");
  });

  it("volta para os aportes se o vínculo sumiu", () => {
    const m = meta({
      vinculo: { tipo: "investimento", id: "sumiu" },
      aportes: [{ id: "a", data: "2026-12-01", valor: 100 }],
    });
    expect(progressoMeta(estado(), m, hoje).guardado).toBe(100);
  });

  it("marca concluída, vencida e sem prazo", () => {
    const cheia = meta({
      aportes: [{ id: "a", data: "2026-07-01", valor: 6500 }],
    });
    expect(progressoMeta(estado(), cheia, hoje).status).toBe("concluida");
    expect(progressoMeta(estado(), cheia, hoje).pct).toBe(100);
    expect(
      progressoMeta(estado(), meta({ prazo: "2026-11-30" }), hoje).status,
    ).toBe("vencida");
    expect(progressoMeta(estado(), meta({}), hoje).status).toBe("sem_prazo");
  });

  it("o valor inicial conta no total, mas não no ritmo nem no mês", () => {
    const m = meta({
      prazo: "2027-11-30",
      criadaEm: "2026-12-11",
      aportes: [{ id: "a", data: "2026-12-11", valor: 1500, inicial: true }],
    });
    const p = progressoMeta(estado(), m, hoje);
    expect(p.guardado).toBe(1500);
    expect(p.noMes).toBe(0);
    expect(p.ritmo).toBeUndefined();
    expect(p.status).toBe("em_andamento");
  });

  it("meta criada no mês sem aportes ainda não tem ritmo", () => {
    const m = meta({ prazo: "2027-12-31", criadaEm: "2026-12-10" });
    const p = progressoMeta(estado(), m, hoje);
    expect(p.ritmo).toBeUndefined();
    expect(p.status).toBe("em_andamento");
  });
});

describe("planoDoMes", () => {
  const hoje = "2026-12-11";
  const meses = ["2026-09", "2026-10", "2026-11"];

  it("sem mês completo de dados não há plano", () => {
    const s = estado({ lancamentos: [tx({ data: "2026-12-02", valor: -10 })] });
    expect(planoDoMes(s, hoje)).toBeNull();
  });

  it("separa renda, fixos, parcelas, dia a dia e metas", () => {
    const lancamentos: Lancamento[] = [];
    meses.forEach((m, i) => {
      lancamentos.push(
        tx({ data: `${m}-05`, valor: 6000, estabelecimento: "Salário" }),
        tx({ data: `${m}-10`, valor: -2000, estabelecimento: "Aluguel" }),
        tx({ data: `${m}-12`, valor: -55.9, estabelecimento: "Netflix" }),
        tx({
          data: `${m}-15`,
          valor: -(900 + i * 300),
          estabelecimento: "Mercado",
        }),
        tx({
          data: `${m}-20`,
          valor: -300,
          estabelecimento: "Loja",
          parcela: { atual: i + 1, total: 5 },
        }),
        // Neutro não conta
        tx({ data: `${m}-25`, valor: -1500, tipo: "fatura" }),
      );
    });
    // Mercado varia demais (900, 1200, 1500): é dia a dia, não fixo.
    const s = estado({
      lancamentos,
      metas: [meta({ prazo: "2027-05-31", alvo: 3000 })],
    });
    const p = planoDoMes(s, hoje)!;
    expect(p.mesesBase).toBe(3);
    expect(p.renda).toBe(6000);
    expect(p.fixos.map((f) => f.nome)).toEqual(["Aluguel", "Netflix"]);
    expect(p.totalFixos).toBe(2055.9);
    expect(p.parcelas).toEqual([{ nome: "Loja (4/5)", valor: 300 }]);
    expect(p.variaveis).toBe(1200);
    expect(p.totalMetas).toBe(500);
    expect(p.sobra).toBe(6000 - 2055.9 - 300 - 1200 - 500);
  });

  it("parcela que acabou no mês passado não entra", () => {
    const s = estado({
      lancamentos: [
        tx({
          data: "2026-11-20",
          valor: -200,
          estabelecimento: "TV",
          parcela: { atual: 10, total: 10 },
        }),
      ],
    });
    expect(planoDoMes(s, hoje)!.parcelas).toEqual([]);
  });
});
