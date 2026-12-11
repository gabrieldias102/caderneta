import { describe, expect, it } from "vitest";
import {
  aplicarSugestoes,
  linhasDoPdf,
  MAX_ITENS_IA,
  paraCategorizar,
} from "../import/ia";
import type { ItemRevisao } from "../types";

const item = (k: string, p: Partial<ItemRevisao> = {}): ItemRevisao => ({
  k,
  data: "2026-12-01",
  descricaoOriginal: `COMPRA ${k}`,
  estabelecimento: `Loja ${k}`,
  valor: -10,
  categoriaId: "",
  confianca: 0,
  porRegra: false,
  editado: false,
  ignorado: false,
  ...p,
});

describe("paraCategorizar", () => {
  it("manda só o que a sugestão local não resolveu", () => {
    const rows = [
      item("sem"),
      item("baixa", { categoriaId: "lazer", confianca: 0.44 }),
      item("alta", { categoriaId: "mercado", confianca: 0.9 }),
      item("regra", { categoriaId: "casa", confianca: 1, porRegra: true }),
      item("editado", { editado: true }),
      item("fatura", { tipo: "fatura" }),
      item("pixpf", { pix: { pessoaFisica: true } }),
      item("dup", { ignorado: true }),
    ];
    expect(paraCategorizar(rows)).toEqual([
      { k: "sem", descricao: "COMPRA sem", valor: -10 },
      { k: "baixa", descricao: "COMPRA baixa", valor: -10 },
    ]);
  });
  it("respeita o limite por pedido", () => {
    const rows = Array.from({ length: MAX_ITENS_IA + 5 }, (_, i) =>
      item(`${i}`),
    );
    expect(paraCategorizar(rows)).toHaveLength(MAX_ITENS_IA);
  });
});

describe("aplicarSugestoes", () => {
  const validas = new Set(["mercado", "lazer", "saude"]);
  it("aplica quando a IA é mais confiante, marcando a origem", () => {
    const [a, b, c, d] = aplicarSugestoes(
      [
        item("a"),
        item("b", { categoriaId: "lazer", confianca: 0.44 }),
        item("c", { categoriaId: "lazer", confianca: 0.8 }),
        item("d"),
      ],
      [
        { k: "a", categoriaId: "saude", confianca: 0.9 },
        { k: "b", categoriaId: "mercado", confianca: 1 },
        { k: "c", categoriaId: "mercado", confianca: 0.6 },
        { k: "d", categoriaId: null, confianca: 0.2 },
      ],
      validas,
    );
    expect([a.categoriaId, a.confianca, a.porIA]).toEqual(["saude", 0.9, true]);
    // Nunca 100%: quem confirma é você.
    expect([b.categoriaId, b.confianca]).toEqual(["mercado", 0.95]);
    expect([c.categoriaId, c.porIA]).toEqual(["lazer", undefined]);
    expect(d.categoriaId).toBe("");
  });
  it("ignora categoria inexistente e itens que você já mexeu", () => {
    const [a, b] = aplicarSugestoes(
      [item("a"), item("b", { editado: true })],
      [
        { k: "a", categoriaId: "inventada", confianca: 0.9 },
        { k: "b", categoriaId: "mercado", confianca: 0.9 },
      ],
      validas,
    );
    expect(a.categoriaId).toBe("");
    expect(b.categoriaId).toBe("");
  });
});

describe("linhasDoPdf", () => {
  it("valida data, descrição e valor", () => {
    expect(
      linhasDoPdf([
        {
          data: "2026-11-03",
          descricao: "  IFOOD   *RESTAURANTE ",
          valor: -45.9,
        },
        { data: "2026-02-30", descricao: "data impossível", valor: -1 },
        { data: "03/11/2026", descricao: "formato errado", valor: -1 },
        { data: "2026-11-04", descricao: "", valor: -1 },
        { data: "2026-11-05", descricao: "zero", valor: 0 },
        { data: "2026-11-06", descricao: "Estorno", valor: 12.345 },
      ]),
    ).toEqual([
      {
        data: "2026-11-03",
        descricaoOriginal: "IFOOD *RESTAURANTE",
        valor: -45.9,
      },
      { data: "2026-11-06", descricaoOriginal: "Estorno", valor: 12.35 },
    ]);
  });
});
