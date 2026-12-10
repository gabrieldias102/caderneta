import { describe, expect, it } from "vitest";
import {
  bancoDoConector,
  categoriaDaPluggy,
  contaParaVincular,
  dataLocal,
  inverterSinalCartao,
  situacao,
} from "../openfinance";
import { CATEGORIAS } from "../seed";
import type { Conexao, Conta } from "../types";

describe("dataLocal", () => {
  it("converte meia-noite de Brasília em UTC para a data local", () => {
    expect(dataLocal("2026-12-05T03:00:00.000Z")).toBe("2026-12-05");
    expect(dataLocal("2026-12-05T02:59:00.000Z")).toBe("2026-12-04");
  });
});

describe("inverterSinalCartao", () => {
  it("inverte quando as compras vêm positivas", () => {
    expect(
      inverterSinalCartao([
        { amount: 50, description: "IFOOD" },
        { amount: 30, description: "UBER" },
        { amount: -500, description: "PAGAMENTO RECEBIDO" },
      ]),
    ).toBe(true);
  });
  it("mantém quando as compras já vêm negativas (como no sandbox)", () => {
    expect(
      inverterSinalCartao([
        { amount: -50, description: "IFOOD" },
        { amount: -30, description: "UBER" },
        { amount: 500, description: "PAGAMENTO RECEBIDO" },
      ]),
    ).toBe(false);
  });
  it("sem compras, não inverte", () => {
    expect(inverterSinalCartao([])).toBe(false);
  });
});

describe("categoriaDaPluggy", () => {
  it("mapeia categorias conhecidas", () => {
    expect(categoriaDaPluggy("Video streaming", CATEGORIAS)).toBe(
      "assinaturas",
    );
    expect(categoriaDaPluggy("Electricity", CATEGORIAS)).toBe("moradia");
    expect(categoriaDaPluggy("Salary", CATEGORIAS)).toBe("salario");
    expect(categoriaDaPluggy("Gyms and fitness centers", CATEGORIAS)).toBe(
      "saude",
    );
    expect(categoriaDaPluggy("Food delivery", CATEGORIAS)).toBe("delivery");
  });
  it("ignora transferências, pagamento de fatura e desconhecidas", () => {
    expect(
      categoriaDaPluggy("Transfer - Bank Slip", CATEGORIAS),
    ).toBeUndefined();
    expect(
      categoriaDaPluggy("Credit card payment", CATEGORIAS),
    ).toBeUndefined();
    expect(categoriaDaPluggy("Something new", CATEGORIAS)).toBeUndefined();
    expect(categoriaDaPluggy(null, CATEGORIAS)).toBeUndefined();
  });
  it("não sugere categoria que o usuário apagou", () => {
    expect(
      categoriaDaPluggy(
        "Video streaming",
        CATEGORIAS.filter((c) => c.id !== "assinaturas"),
      ),
    ).toBeUndefined();
  });
});

describe("contaParaVincular", () => {
  const nu: Conta = {
    id: "a",
    nome: "Nubank",
    tipo: "cartao",
    sub: "",
    banco: "nubank",
  };
  it("vincula a única conta do mesmo banco e tipo", () => {
    expect(bancoDoConector("Nubank")).toBe("nubank");
    expect(contaParaVincular([nu], "Nubank", "cartao")?.id).toBe("a");
  });
  it("não vincula com tipo diferente, ambiguidade ou já vinculada", () => {
    expect(contaParaVincular([nu], "Nubank", "conta")).toBeUndefined();
    expect(
      contaParaVincular([nu, { ...nu, id: "b" }], "Nubank", "cartao"),
    ).toBeUndefined();
    expect(
      contaParaVincular([{ ...nu, externalId: "x" }], "Nubank", "cartao"),
    ).toBeUndefined();
  });
});

describe("situacao", () => {
  const base: Conexao = { id: "1", conector: "Banco", status: "UPDATED" };
  const agora = Date.parse("2026-12-10T12:00:00Z");
  it("ok, atualizando e erro de login", () => {
    expect(situacao(base, agora).tipo).toBe("ok");
    expect(situacao({ ...base, status: "UPDATING" }, agora).tipo).toBe(
      "atualizando",
    );
    expect(situacao({ ...base, status: "LOGIN_ERROR" }, agora).tipo).toBe(
      "acao",
    );
  });
  it("avisa quando o consentimento está para vencer ou venceu", () => {
    const s = situacao(
      { ...base, consentimentoAte: "2026-12-15T12:00:00Z" },
      agora,
    );
    expect(s).toEqual({
      tipo: "acao",
      texto: "A autorização vence em 5 dias.",
    });
    expect(
      situacao({ ...base, consentimentoAte: "2026-12-01T00:00:00Z" }, agora)
        .tipo,
    ).toBe("acao");
    expect(
      situacao({ ...base, consentimentoAte: "2027-06-01T00:00:00Z" }, agora)
        .tipo,
    ).toBe("ok");
  });
});
