import { describe, expect, it } from "vitest";
import { paramsValidos } from "../agentes/catalogo";
import {
  avaliar,
  assinaturas,
  fatura,
  gastoAlto,
  numerosSemana,
  orcamento,
  saldoBaixo,
  segundaDe,
  textoSemana,
} from "../agentes/regras";
import type { DataState, Lancamento } from "../types";

let n = 0;
const l = (
  data: string,
  valor: number,
  p: Partial<Lancamento> = {},
): Lancamento => ({
  id: `l${++n}`,
  data,
  valor,
  descricaoOriginal: p.descricao ?? "",
  descricao: "",
  estabelecimento: p.descricao ?? "",
  contaId: "nu",
  origem: "manual",
  ...p,
});

const base = (
  lancamentos: Lancamento[],
  extra: Partial<DataState> = {},
): DataState => ({
  version: 1,
  nome: "Ana",
  metas: [],
  categorias: [
    { id: "mercado", nome: "Mercado" },
    { id: "delivery", nome: "Delivery" },
  ],
  contas: [{ id: "nu", nome: "Nubank", tipo: "conta", sub: "", saldo: 150 }],
  lancamentos,
  regras: [],
  orcamentos: {},
  importacoes: [],
  prefs: {} as DataState["prefs"],
  ...extra,
});

const HOJE = "2026-12-10";

describe("catálogo", () => {
  it("completa e limita os parâmetros", () => {
    expect(paramsValidos("orcamento", {})).toEqual({ pct: 80 });
    expect(paramsValidos("orcamento", { pct: 10 })).toEqual({ pct: 50 });
    expect(paramsValidos("fatura", { dias: "3", outro: 1 })).toEqual({
      dias: 3,
    });
    expect(paramsValidos("assinaturas", { x: 1 })).toEqual({});
  });
});

describe("orçamento", () => {
  const s = base(
    [
      l("2026-12-02", -85, { categoriaId: "delivery" }),
      l("2026-12-03", -120, { categoriaId: "mercado" }),
      l("2026-11-03", -999, { categoriaId: "mercado" }),
    ],
    { orcamentos: { delivery: 100, mercado: 100 } },
  );
  it("avisa ao chegar na parte e ao estourar, com chaves diferentes", () => {
    const a = orcamento(s, HOJE, { pct: 80 });
    expect(a.map((x) => x.chave).sort()).toEqual([
      "orcamento:2026-12:delivery:parte",
      "orcamento:2026-12:mercado:estourou",
    ]);
  });
  it("não avisa abaixo da parte escolhida", () => {
    expect(orcamento(s, HOJE, { pct: 90 }).map((x) => x.chave)).toEqual([
      "orcamento:2026-12:mercado:estourou",
    ]);
  });
});

describe("fatura", () => {
  const s = base([], {
    contas: [
      {
        id: "c1",
        nome: "Itaú",
        tipo: "cartao",
        sub: "",
        vencimento: "2026-12-13",
        faturaAtual: 500,
      },
      {
        id: "c2",
        nome: "Inter",
        tipo: "cartao",
        sub: "",
        vencimento: "2026-12-30",
        faturaAtual: 50,
      },
      {
        id: "c3",
        nome: "Zerado",
        tipo: "cartao",
        sub: "",
        vencimento: "2026-12-11",
        faturaAtual: 0,
      },
    ],
  });
  it("avisa só dentro da antecedência e com fatura a pagar", () => {
    const a = fatura(s, HOJE, { dias: 5 });
    expect(a).toHaveLength(1);
    expect(a[0].chave).toBe("fatura:c1:2026-12-13");
    expect(a[0].titulo).toBe("Fatura do Itaú vence em 3 dias");
  });
});

describe("gasto fora do padrão", () => {
  it("avisa acima do valor e bem acima da mediana da categoria", () => {
    const hist = [1, 2, 3, 4, 5].map((i) =>
      l(`2026-11-0${i}`, -40, { categoriaId: "delivery", descricao: "iFood" }),
    );
    const s = base([
      ...hist,
      l("2026-12-08", -900, { descricao: "Loja" }),
      l("2026-12-09", -150, {
        categoriaId: "delivery",
        descricao: "Restaurante",
      }),
      l("2026-12-09", -60, { categoriaId: "delivery", descricao: "iFood" }),
      l("2026-11-20", -5000, { descricao: "Antigo" }),
    ]);
    const a = gastoAlto(s, HOJE, { valor: 500 });
    expect(a.map((x) => x.titulo.replace(/\s/g, " "))).toEqual([
      "Gasto de R$ 900,00 em Loja",
      "Gasto de R$ 150,00 em Restaurante",
    ]);
  });
});

describe("assinaturas", () => {
  const mes = (ym: string, v: number, nome = "Netflix") =>
    l(`${ym}-05`, -v, { descricao: nome });
  it("detecta cobrança nova depois de três meses seguidos", () => {
    const s = base([
      l("2026-09-01", -10, { descricao: "Padaria" }),
      mes("2026-10", 39.9),
      mes("2026-11", 39.9),
      mes("2026-12", 39.9),
    ]);
    const a = assinaturas(s, HOJE);
    expect(a.map((x) => x.chave)).toEqual(["assinatura:nova:NETFLIX"]);
  });
  it("não chama de nova sem dados do mês anterior às três cobranças", () => {
    const s = base([
      mes("2026-10", 39.9),
      mes("2026-11", 39.9),
      mes("2026-12", 39.9),
    ]);
    expect(assinaturas(s, HOJE)).toEqual([]);
  });
  it("avisa aumento de preço", () => {
    const s = base([
      mes("2026-08", 39.9),
      mes("2026-09", 39.9),
      mes("2026-10", 39.9),
      mes("2026-11", 39.9),
      mes("2026-12", 44.9),
    ]);
    const a = assinaturas(s, HOJE);
    expect(a.map((x) => x.chave)).toEqual([
      "assinatura:aumento:NETFLIX:2026-12",
    ]);
  });
  it("ignora parcelas e cobranças que pararam", () => {
    const s = base([
      l("2026-07-01", -10),
      mes("2026-08", 20, "Antiga"),
      mes("2026-09", 20, "Antiga"),
      mes("2026-10", 20, "Antiga"),
      ...["2026-10", "2026-11", "2026-12"].map((ym, i) =>
        l(`${ym}-02`, -100, {
          descricao: "Loja",
          parcela: { atual: i + 1, total: 3 },
        }),
      ),
    ]);
    expect(assinaturas(s, HOJE)).toEqual([]);
  });
});

describe("saldo baixo", () => {
  it("avisa uma vez por conta por mês", () => {
    const a = saldoBaixo(base([]), HOJE, { valor: 200 });
    expect(a.map((x) => x.chave)).toEqual(["saldo:nu:2026-12"]);
    expect(saldoBaixo(base([]), HOJE, { valor: 100 })).toEqual([]);
  });
});

describe("resumo semanal", () => {
  it("usa a semana passada, de segunda a domingo", () => {
    expect(segundaDe("2026-12-10")).toBe("2026-12-07");
    expect(segundaDe("2026-12-07")).toBe("2026-12-07");
    expect(segundaDe("2026-12-13")).toBe("2026-12-07");
    const s = base([
      l("2026-11-30", -100, { categoriaId: "mercado", descricao: "Mercado X" }),
      l("2026-12-06", -50, { categoriaId: "delivery", descricao: "iFood" }),
      l("2026-12-07", -999, { categoriaId: "mercado" }),
      l("2026-11-23", -75, { categoriaId: "mercado" }),
    ]);
    const n = numerosSemana(s, HOJE)!;
    expect([n.de, n.ate, n.despesas]).toEqual([
      "2026-11-30",
      "2026-12-06",
      150,
    ]);
    // Só uma das 4 semanas anteriores tem movimento: não compara.
    expect(n.mediaAnterior).toBeNull();
    expect(textoSemana(n)).not.toContain("média");
    const cheio = base([
      ...s.lancamentos,
      l("2026-11-16", -50, { categoriaId: "mercado" }),
      l("2026-11-09", -75, { categoriaId: "mercado" }),
    ]);
    const m = numerosSemana(cheio, HOJE)!;
    expect(m.mediaAnterior).toBe(200 / 4);
    expect(textoSemana(m)).toContain("200% acima da média");
    expect(numerosSemana(base([]), HOJE)).toBeNull();
  });
});

describe("metas", () => {
  const m = {
    id: "m1",
    nome: "Viagem",
    alvo: 6000,
    prazo: "2027-05-31",
    criadaEm: "2026-06-01",
    aportes: [{ id: "a", data: "2026-09-05", valor: 3000 }],
  };

  it("lembra a partir do dia escolhido quando o mês está abaixo do plano", () => {
    const s = base([], { metas: [m] });
    expect(avaliar("metas", { dia: 20 }, s, "2026-12-11")).toEqual([]);
    const [v] = avaliar("metas", { dia: 20 }, s, "2026-12-21");
    expect(v.chave).toBe("meta:2026-12:m1:lembrete");
    expect(v.titulo).toContain("Viagem");
  });

  it("não lembra quem já guardou o do mês", () => {
    const s = base([], {
      metas: [
        {
          ...m,
          aportes: [...m.aportes, { id: "b", data: "2026-12-02", valor: 600 }],
        },
      ],
    });
    expect(avaliar("metas", { dia: 1 }, s, "2026-12-21")).toEqual([]);
  });

  it("comemora a meta concluída e avisa o prazo vencido", () => {
    const cheia = {
      ...m,
      aportes: [{ id: "a", data: "2026-09-05", valor: 6000 }],
    };
    const vencida = { ...m, id: "m2", prazo: "2026-11-30" };
    const s = base([], { metas: [cheia, vencida] });
    expect(
      avaliar("metas", { dia: 20 }, s, "2026-12-11").map((v) => v.chave),
    ).toEqual(["meta:m1:concluida", "meta:m2:vencida:2026-11-30"]);
  });
});
