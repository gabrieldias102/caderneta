"use client";

import { useState } from "react";
import { ChevronDown, Pencil, PiggyBank, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconBadge } from "@/components/ui/icon-badge";
import { EmptyState, PageHeader, Section } from "@/components/ui/layout";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Tag, type TagVariant } from "@/components/ui/tag";
import { cn } from "@/lib/cn";
import {
  MES,
  brl,
  brl0,
  fmtDFull,
  monIdx,
  monLabel,
  monthOf,
} from "@/lib/format";
import {
  type ItemPlano,
  type StatusMeta,
  planoDoMes,
  progressoMeta,
  vinculoNome,
} from "@/lib/metas";
import { useApp } from "@/lib/store";
import type { Meta } from "@/lib/types";
import { AporteDialog } from "./aporte-dialog";
import { MetaDialog } from "./meta-dialog";

const STATUS: Record<StatusMeta, { label: string; variant: TagVariant }> = {
  concluida: { label: "Concluída", variant: "accent" },
  vencida: { label: "Prazo passou", variant: "outline" },
  no_ritmo: { label: "No ritmo", variant: "accent" },
  atrasada: { label: "Abaixo do ritmo", variant: "outline" },
  em_andamento: { label: "Em andamento", variant: "neutral" },
  sem_prazo: { label: "Sem prazo", variant: "neutral" },
};

export function Metas() {
  const { data } = useApp();
  const [editando, setEditando] = useState<Meta | "nova" | null>(null);
  const [aporte, setAporte] = useState<Meta | null>(null);

  return (
    <>
      <PageHeader kicker="Planejamento" title="Metas">
        <Button variant="primary" onClick={() => setEditando("nova")}>
          <Plus size={16} />
          Nova meta
        </Button>
      </PageHeader>

      <PlanoDoMes />

      <h4 className="mt-7 mb-2">Suas metas</h4>
      {data.metas.length === 0 && (
        <EmptyState>
          Nenhuma meta ainda. Crie uma para a reserva de emergência, uma viagem
          ou a entrada de um imóvel: o app calcula quanto guardar por mês e
          acompanha o seu ritmo.
        </EmptyState>
      )}
      <div className="grid gap-3">
        {data.metas.map((m) => (
          <CartaoMeta
            key={m.id}
            meta={m}
            onEditar={() => setEditando(m)}
            onAporte={() => setAporte(m)}
          />
        ))}
      </div>

      {editando && (
        <MetaDialog
          meta={editando === "nova" ? undefined : editando}
          onClose={() => setEditando(null)}
        />
      )}
      {aporte && <AporteDialog meta={aporte} onClose={() => setAporte(null)} />}
    </>
  );
}

function CartaoMeta({
  meta: m,
  onEditar,
  onAporte,
}: {
  meta: Meta;
  onEditar: () => void;
  onAporte: () => void;
}) {
  const { data, hoje } = useApp();
  const p = progressoMeta(data, m, hoje);
  const vinculo = vinculoNome(data, m);
  const st = STATUS[p.status];

  let dica: string;
  if (p.status === "concluida") dica = "Você chegou lá. Parabéns!";
  else if (p.status === "vencida")
    dica = `O prazo era ${fmtDFull(m.prazo!)}. Ajuste o prazo para recalcular.`;
  else if (p.porMes)
    dica = `Guarde ${brl(p.porMes)} por mês para chegar até ${monLabel(monthOf(m.prazo!), true)}.`;
  else if (p.previsao)
    dica = `No ritmo atual (${brl(p.ritmo!)} por mês), chega em ${monLabel(p.previsao, true)}.`;
  else dica = "Registre um aporte para começar a acompanhar o ritmo.";

  return (
    <Section className="grid gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <IconBadge tone="accentSoft">
          <PiggyBank size={18} />
        </IconBadge>
        <div className="mr-auto min-w-0">
          <div className="truncate text-xl font-semibold">{m.nome}</div>
          <div className="text-xs text-neutral-700">
            {vinculo ? `Saldo de ${vinculo}` : "Aportes registrados à mão"}
            {m.prazo && ` · até ${monLabel(monthOf(m.prazo), true)}`}
          </div>
        </div>
        <Tag variant={st.variant}>{st.label}</Tag>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-2xl font-extrabold num">
          {brl(p.guardado)}{" "}
          <span className="text-md font-normal text-neutral-700">
            de {brl0(m.alvo)}
          </span>
        </span>
        <span className="text-md num">{Math.floor(p.pct)}%</span>
      </div>
      <ProgressBar
        value={p.pct}
        className="h-2.5"
        fillClassName={p.status === "atrasada" ? "bg-accent-700" : undefined}
      />
      <div className="text-sm text-pretty">{dica}</div>
      {p.ritmo != null && p.status !== "concluida" && (
        <div className="text-xs num text-neutral-700">
          Este mês: {brl(p.noMes ?? 0)}
          {p.porMes ? ` de ${brl(p.porMes)}` : ""} · média recente{" "}
          {brl(p.ritmo)}/mês
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!vinculo && (
          <Button size="sm" variant="primary" onClick={onAporte}>
            <Plus size={14} />
            Registrar aporte
          </Button>
        )}
        <Button size="sm" onClick={onEditar}>
          <Pencil size={14} />
          Editar
        </Button>
      </div>
    </Section>
  );
}

function PlanoDoMes() {
  const { data, hoje } = useApp();
  const plano = planoDoMes(data, hoje);
  if (!plano)
    return (
      <Section>
        <h4>Plano do mês</h4>
        <EmptyState>
          Quando houver pelo menos um mês completo de lançamentos, o plano do
          mês aparece aqui: quanto costuma entrar, o que já está comprometido e
          quanto sobra para as metas.
        </EmptyState>
      </Section>
    );
  const negativo = plano.sobra < 0;
  return (
    <Section className="grid gap-1">
      <div className="flex flex-wrap items-baseline gap-2 border-b border-divider pb-2">
        <h4 className="mr-auto">Plano de {MES[monIdx(monthOf(hoje))]}</h4>
        <span className="text-xs text-neutral-700">
          Média de {plano.mesesBase} {plano.mesesBase > 1 ? "meses" : "mês"}
        </span>
      </div>
      <Linha nome="Costuma entrar" valor={plano.renda} positivo />
      <Grupo
        nome="Cobranças fixas"
        total={plano.totalFixos}
        itens={plano.fixos}
      />
      <Grupo
        nome="Parcelas do mês"
        total={plano.totalParcelas}
        itens={plano.parcelas}
      />
      <Linha nome="Dia a dia (média)" valor={plano.variaveis} />
      <Grupo nome="Metas" total={plano.totalMetas} itens={plano.metas} />
      <div className="mt-1 flex items-baseline justify-between border-t border-divider pt-2.5">
        <span className="text-md font-semibold">
          {negativo ? "Falta" : "Sobra prevista"}
        </span>
        <span
          className={cn(
            "text-2xl font-extrabold num",
            negativo && "text-accent-700",
          )}
        >
          {brl(Math.abs(plano.sobra))}
        </span>
      </div>
      <p className="text-xs text-pretty text-neutral-700">
        {negativo
          ? "Do jeito que está, o mês fecha no vermelho. Dá para alongar o prazo de uma meta, cortar uma cobrança fixa ou segurar o dia a dia."
          : plano.sobra > 0 && plano.metas.length === 0
            ? "Que tal dar um destino para essa sobra? Crie uma meta e o valor por mês entra neste plano."
            : "Baseado nos seus lançamentos. Cobranças fixas são as que se repetiram todo mês com valor parecido."}
      </p>
    </Section>
  );
}

function Linha({
  nome,
  valor,
  positivo,
}: {
  nome: string;
  valor: number;
  positivo?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between py-1.5 text-md">
      <span>{nome}</span>
      <span className={cn("num", positivo && "font-semibold")}>
        {positivo ? "" : "− "}
        {brl(valor)}
      </span>
    </div>
  );
}

/** Linha com total que abre a lista do que a compõe. */
function Grupo({
  nome,
  total,
  itens,
}: {
  nome: string;
  total: number;
  itens: ItemPlano[];
}) {
  const [aberto, setAberto] = useState(false);
  if (!itens.length) return <Linha nome={nome} valor={0} />;
  return (
    <div>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
        className="flex w-full items-baseline justify-between py-1.5 text-left text-md hover:text-accent-700"
      >
        <span className="flex items-center gap-1">
          {nome}
          <span className="text-xs text-neutral-700">({itens.length})</span>
          <ChevronDown
            size={14}
            className={cn("transition-transform", aberto && "rotate-180")}
          />
        </span>
        <span className="num">− {brl(total)}</span>
      </button>
      {aberto && (
        <ul className="mb-1 grid gap-0.5 border-l-2 border-divider pl-3">
          {itens.map((x, i) => (
            <li
              key={i}
              className="flex justify-between gap-3 text-sm text-neutral-700"
            >
              <span className="truncate">{x.nome}</span>
              <span className="num">{brl(x.valor)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
