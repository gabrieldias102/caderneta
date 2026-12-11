import { describe, expect, it } from "vitest";
import {
  metasEPlano,
  alcance,
  buscarLancamentos,
  contasESaldos,
  evolucaoMensal,
  orcamentosDoMes,
  resumoPeriodo,
} from "../assistente/consultas";
import { seedState } from "../seed";
import type { DataState, Lancamento } from "../types";

const l = (
  p: Partial<Lancamento> & Pick<Lancamento, "id" | "data" | "valor">,
): Lancamento => ({
  descricaoOriginal: p.descricao ?? "",
  descricao: "",
  estabelecimento: "",
  contaId: "nu",
  origem: "manual",
  ...p,
});

const estado: DataState = {
  version: 1,
  nome: "Ana",
  metas: [],
  categorias: [
    { id: "mercado", nome: "Mercado" },
    { id: "delivery", nome: "Delivery" },
    { id: "salario", nome: "Salário" },
  ],
  contas: [
    { id: "nu", nome: "Nubank", tipo: "conta", sub: "", saldo: 1000 },
    {
      id: "cc",
      nome: "Cartão Itaú",
      tipo: "cartao",
      sub: "",
      faturaAtual: 300,
      limite: 2000,
    },
  ],
  lancamentos: [
    l({
      id: "1",
      data: "2026-12-01",
      valor: 5000,
      descricao: "Salário",
      categoriaId: "salario",
    }),
    l({
      id: "2",
      data: "2026-12-03",
      valor: -200.5,
      descricao: "Pão de Açúcar",
      categoriaId: "mercado",
    }),
    l({
      id: "3",
      data: "2026-12-05",
      valor: -45.9,
      descricao: "iFood",
      categoriaId: "delivery",
      contaId: "cc",
    }),
    l({
      id: "4",
      data: "2026-12-06",
      valor: -300,
      descricao: "Pagamento da fatura",
      tipo: "fatura",
    }),
    l({
      id: "5",
      data: "2026-11-20",
      valor: -80,
      descricao: "iFood",
      categoriaId: "delivery",
      contaId: "cc",
    }),
    l({ id: "6", data: "2026-11-21", valor: -10, descricao: "Banca" }),
  ],
  regras: [],
  orcamentos: { delivery: 100, mercado: 0 },
  importacoes: [],
  prefs: {} as DataState["prefs"],
  investimentos: [
    { id: "i", conexaoId: "x", nome: "CDB", tipo: "FIXED_INCOME", saldo: 500 },
  ],
};

describe("consultas do assistente", () => {
  it("resume o período sem contar pagamento de fatura", () => {
    const r = resumoPeriodo(estado, "2026-12-01", "2026-12-31");
    expect(r.receitas).toBe(5000);
    expect(r.despesas).toBe(246.4);
    expect(r.porCategoria[0]).toEqual({
      categoria: "Mercado",
      valor: 200.5,
      percentual: 81,
    });
    expect(r.maioresDespesas.map((x) => x.descricao)).toEqual([
      "Pão de Açúcar",
      "iFood",
    ]);
  });

  it("busca por texto sem acento nem caixa e soma o que achou", () => {
    const r = buscarLancamentos(estado, { texto: "IFOOD" });
    expect("encontrados" in r && r.encontrados).toBe(2);
    expect("soma" in r && r.soma).toBe(-125.9);
    const p = buscarLancamentos(estado, { texto: "pao de acucar" });
    expect("encontrados" in p && p.encontrados).toBe(1);
  });

  it("filtra por categoria e conta pelo nome e avisa quando não existe", () => {
    const r = buscarLancamentos(estado, {
      categoria: "delivery",
      de: "2026-12-01",
    });
    expect("encontrados" in r && r.encontrados).toBe(1);
    const c = buscarLancamentos(estado, { conta: "itau" });
    expect("encontrados" in c && c.encontrados).toBe(2);
    expect(buscarLancamentos(estado, { categoria: "Viagem" })).toHaveProperty(
      "erro",
    );
  });

  it("respeita o limite de itens, mas soma todos", () => {
    const r = buscarLancamentos(estado, { tipo: "despesa", limite: 1 });
    expect("mostrando" in r && r.mostrando).toBe(1);
    expect("encontrados" in r && r.encontrados).toBe(4);
  });

  it("calcula patrimônio e orçamentos", () => {
    expect(contasESaldos(estado).patrimonio).toBe(1200);
    const o = orcamentosDoMes(estado, "2026-12");
    expect(o.orcamentos).toEqual([
      {
        categoria: "Delivery",
        limite: 100,
        gasto: 45.9,
        restante: 54.1,
        percentual: 46,
      },
    ]);
  });

  it("monta a evolução mensal terminando no mês atual", () => {
    const r = evolucaoMensal(estado, 2, "2026-12-10");
    expect(r.meses.map((m) => m.mes)).toEqual(["2026-11", "2026-12"]);
    expect(r.meses[0].despesas).toBe(90);
    expect(r.meses[1].parcial).toBe(true);
    expect(evolucaoMensal(estado, 99, "2026-12-10").meses).toHaveLength(12);
  });

  it("informa o alcance dos dados", () => {
    expect(alcance(estado)).toEqual({ de: "2026-11-20", ate: "2026-12-06" });
  });
});

describe("metasEPlano", () => {
  it("traz progresso e quanto guardar, com valores já calculados", () => {
    const s = seedState();
    const r = metasEPlano(s, "2026-09-23");
    const chile = r.metas.find((m) => m.nome === "Viagem para o Chile")!;
    expect(chile.guardado).toBe(2000);
    expect(chile.falta).toBe(6000);
    // (6000 que faltam + 500 guardados em setembro) / 5 meses (set a jan)
    expect(chile.guardarPorMes).toBe(1300);
    expect(chile.origemDoValor).toBe("aportes registrados à mão");
    expect(r.planoDoMes?.rendaMedia).toBeGreaterThan(0);
  });
});
