"use client";

import { BigNumber, Card } from "@/components/ui/layout";
import { brl } from "@/lib/format";
import { useApp } from "@/lib/store";

const TIPOS: Record<string, string> = {
  FIXED_INCOME: "Renda fixa",
  MUTUAL_FUND: "Fundos",
  EQUITY: "Ações e FIIs",
  ETF: "ETFs",
  SECURITY: "Previdência e títulos",
  COE: "COE",
  OTHER: "Outros",
};

/** Contas + investimentos − faturas em aberto. Só aparece quando há investimentos. */
export function Patrimonio() {
  const { data } = useApp();
  const invs = data.investimentos ?? [];
  if (!invs.length) return null;
  const emConta = data.contas
    .filter((c) => c.tipo === "conta")
    .reduce((a, c) => a + (c.saldo ?? 0), 0);
  const faturas = data.contas
    .filter((c) => c.tipo === "cartao")
    .reduce((a, c) => a + (c.faturaAtual ?? 0), 0);
  const investido = invs.reduce((a, i) => a + i.saldo, 0);
  const porTipo = Object.entries(
    invs.reduce<Record<string, number>>((a, i) => {
      a[i.tipo] = (a[i.tipo] ?? 0) + i.saldo;
      return a;
    }, {}),
  ).sort((x, y) => y[1] - x[1]);

  return (
    <Card className="mb-8 grid gap-3 p-4.5">
      <div>
        <div className="text-xs text-neutral-700">Patrimônio</div>
        <BigNumber>{brl(emConta + investido - faturas)}</BigNumber>
        <div className="text-xs text-neutral-700">
          {brl(emConta)} em conta + {brl(investido)} investidos − {brl(faturas)}{" "}
          em faturas
        </div>
      </div>
      <ul className="grid gap-1.5 text-md">
        {porTipo.map(([tipo, v]) => (
          <li key={tipo} className="flex justify-between gap-3">
            <span>{TIPOS[tipo] ?? tipo}</span>
            <span className="num">{brl(v)}</span>
          </li>
        ))}
      </ul>
      <details className="text-sm">
        <summary className="cursor-pointer text-neutral-700">
          Ver os {invs.length} investimentos
        </summary>
        <ul className="mt-2 grid gap-1">
          {invs.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {i.nome}
                {i.instituicao ? (
                  <span className="text-neutral-700"> · {i.instituicao}</span>
                ) : null}
              </span>
              <span className="num">{brl(i.saldo)}</span>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
