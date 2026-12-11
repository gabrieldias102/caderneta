"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, BellRing, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/controls";
import { Input } from "@/components/ui/form";
import { IconBadge } from "@/components/ui/icon-badge";
import {
  EmptyState,
  PageHeader,
  Section,
  SectionHeader,
} from "@/components/ui/layout";
import { Tag } from "@/components/ui/tag";
import { useAgentesApi, useMarcarLidos } from "@/hooks/use-agentes";
import {
  AGENTES,
  TIPOS_AGENTE,
  type ParamAgente,
  type TipoAgente,
  type TipoAgenteId,
} from "@/lib/agentes/catalogo";
import { cn } from "@/lib/cn";
import { PLANOS } from "@/lib/planos";
import { useApp } from "@/lib/store";
import type { Agente, Aviso } from "@/lib/types";

const quando = (iso: string) => {
  const d = new Date(iso);
  const min = Math.round((Date.now() - d.getTime()) / 60_000);
  if (min < 2) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
};

export function Agentes() {
  const { data } = useApp();
  const agentes = data.agentes ?? [];
  const plano = PLANOS[data.conta?.plano.id ?? "gratis"];
  const ativos = agentes.filter((a) => a.ativo).length;
  const limite = plano.limites.agentes;

  return (
    <>
      <PageHeader
        kicker={`${ativos} de ${limite} ${limite === 1 ? "agente ativo" : "agentes ativos"} no plano ${plano.nome}`}
        title="Agentes"
      />
      <p className="mb-5 max-w-160 text-md text-neutral-700">
        Agentes vigiam seus dados sozinhos, todo dia e sempre que um banco
        conectado traz lançamentos novos. Quando encontram algo, deixam um aviso
        aqui e, se você quiser, mandam por e-mail.
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="grid gap-3">
          {TIPOS_AGENTE.map((tipo) => (
            <CartaoAgente
              key={tipo}
              tipo={tipo}
              agente={agentes.find((a) => a.id === tipo)}
              cheio={ativos >= limite}
            />
          ))}
        </div>
        <CaixaDeAvisos avisos={data.avisos ?? []} />
      </div>
    </>
  );
}

/* ── Agente ──────────────────────────────────────────────────────────────── */

function CartaoAgente({
  tipo,
  agente,
  cheio,
}: {
  tipo: TipoAgenteId;
  agente?: Agente;
  cheio: boolean;
}) {
  const def: TipoAgente = AGENTES[tipo];
  const { chamar, ocupado } = useAgentesApi();
  const { flash } = useApp();
  const ligado = !!agente?.ativo;
  const bloqueado = !ligado && cheio;

  const resultado = (r: { avisos?: number } | null) => {
    if (r?.avisos)
      flash(`${r.avisos} ${r.avisos === 1 ? "aviso novo" : "avisos novos"}`);
    else if (r) flash("Agente salvo. Nada a avisar por enquanto.");
  };

  const alternar = async () => {
    if (ligado)
      await chamar(tipo, "/api/agentes", "PATCH", { id: tipo, ativo: false });
    else if (agente)
      resultado(
        await chamar(tipo, "/api/agentes", "PATCH", { id: tipo, ativo: true }),
      );
    else resultado(await chamar(tipo, "/api/agentes", "POST", { tipo }));
  };

  return (
    <Section className={cn(ligado && "outline-2 outline-accent/40")}>
      <div className="flex items-start gap-3">
        <IconBadge tone={ligado ? "accent" : "muted"} size="md">
          {ligado ? <BellRing size={16} /> : <Bell size={16} />}
        </IconBadge>
        <div className="min-w-0 flex-1">
          <div className="text-md font-semibold">{def.nome}</div>
          <div className="text-xs text-neutral-700">{def.descricao}</div>
          <div className="mt-1 text-2xs text-neutral-600">
            {def.quando}
            {ligado && agente?.ultimaExecucao
              ? ` · rodou ${quando(agente.ultimaExecucao)}`
              : ""}
          </div>
        </div>
        <Switch
          label={`${ligado ? "Desligar" : "Ligar"} ${def.nome}`}
          checked={ligado}
          onChange={() => {
            if (bloqueado)
              flash(
                "Seu plano já está no limite de agentes ativos. Desligue outro primeiro.",
              );
            else if (!ocupado) void alternar();
          }}
        />
      </div>
      {ligado && agente && (
        <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3 border-t border-divider pt-3 pl-11">
          {def.params.map((p) => (
            <CampoParam
              key={p.chave}
              p={p}
              valor={agente.params[p.chave] ?? p.padrao}
              salvar={async (v) =>
                resultado(
                  await chamar(tipo, "/api/agentes", "PATCH", {
                    id: tipo,
                    params: { ...agente.params, [p.chave]: v },
                  }),
                )
              }
            />
          ))}
          <label className="flex items-center gap-2 text-sm">
            <Switch
              label="Também avisar por e-mail"
              checked={agente.email}
              onChange={() =>
                void chamar(tipo, "/api/agentes", "PATCH", {
                  id: tipo,
                  email: !agente.email,
                })
              }
            />
            <Mail size={14} aria-hidden /> Também por e-mail
          </label>
        </div>
      )}
      {bloqueado && (
        <div className="mt-2 pl-11 text-2xs text-neutral-600">
          Disponível com outro agente desligado ou num plano maior.
        </div>
      )}
    </Section>
  );
}

function CampoParam({
  p,
  valor,
  salvar,
}: {
  p: ParamAgente;
  valor: number;
  salvar: (v: number) => void;
}) {
  const [texto, setTexto] = useState(String(valor));
  const [base, setBase] = useState(valor);
  // Valor mudou no servidor (ex.: preso aos limites): mostra o novo.
  if (valor !== base) {
    setBase(valor);
    setTexto(String(valor));
  }
  const id = `param-${p.chave}`;
  const enviar = () => {
    const v = Number(texto.replace(",", "."));
    if (!Number.isFinite(v)) return setTexto(String(valor));
    if (v !== valor) salvar(v);
  };
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-neutral-700">
        {p.rotulo}
      </label>
      <div className="flex items-center gap-1.5">
        {p.unidade === "R$" && <span className="text-sm">R$</span>}
        <Input
          id={id}
          inputMode="decimal"
          className="min-h-9 w-24 py-1.5"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={enviar}
          onKeyDown={(e) => e.key === "Enter" && enviar()}
        />
        {p.unidade !== "R$" && <span className="text-sm">{p.unidade}</span>}
      </div>
    </div>
  );
}

/* ── Avisos ──────────────────────────────────────────────────────────────── */

function CaixaDeAvisos({ avisos }: { avisos: Aviso[] }) {
  const marcar = useMarcarLidos();
  const naoLidos = avisos.filter((a) => !a.lido);
  return (
    <Section className="lg:sticky lg:top-4">
      <SectionHeader title="Avisos">
        {naoLidos.length > 0 && (
          <>
            <Tag variant="accent">{naoLidos.length} novos</Tag>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void marcar({ todos: true })}
            >
              Marcar como lidos
            </Button>
          </>
        )}
      </SectionHeader>
      {avisos.length === 0 && (
        <EmptyState>
          Nenhum aviso ainda. Ligue um agente e ele avisa aqui quando encontrar
          algo.
        </EmptyState>
      )}
      <ul className="grid">
        {avisos.slice(0, 50).map((a) => (
          <li key={a.id} className="border-b border-divider py-3 last:border-0">
            <Link
              href={a.href ?? "/agentes"}
              onClick={() => !a.lido && void marcar({ ids: [a.id] })}
              className="group grid gap-0.5 no-underline"
            >
              <span className="flex items-baseline gap-2">
                {!a.lido && (
                  <span
                    aria-label="novo"
                    className="size-2 flex-none translate-y-[-1px] rounded-full bg-accent"
                  />
                )}
                <span
                  className={cn(
                    "text-md text-fg group-hover:underline",
                    !a.lido && "font-semibold",
                  )}
                >
                  {a.titulo}
                </span>
                <span className="ml-auto flex-none text-2xs text-neutral-600">
                  {quando(a.criadoEm)}
                </span>
              </span>
              <span className="text-xs text-pretty text-neutral-700">
                {a.texto}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
