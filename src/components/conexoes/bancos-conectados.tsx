"use client";

import { useState } from "react";
import { Landmark, Link2, RefreshCw, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/layout";
import { Tag } from "@/components/ui/tag";
import { situacao } from "@/lib/openfinance";
import { useApp } from "@/lib/store";
import type { Conexao } from "@/lib/types";
import { useConectarBanco } from "./use-conectar";

const quando = (iso?: string) => {
  if (!iso) return "ainda não atualizado";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 2) return "atualizado agora";
  if (min < 60) return `atualizado há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `atualizado há ${h} h`;
  return `atualizado em ${new Date(iso).toLocaleDateString("pt-BR")}`;
};

/** Bancos conectados por Open Finance, com atualizar, reconectar e desconectar. */
export function BancosConectados() {
  const { data } = useApp();
  const { abrir, ocupado } = useConectarBanco();
  const conexoes = data.conexoes ?? [];

  return (
    <section className="mb-8" aria-labelledby="bancos-titulo">
      <div className="mb-2.5 flex items-center gap-3">
        <h5 id="bancos-titulo" className="mr-auto">
          Bancos conectados
        </h5>
        <Button
          size="sm"
          variant="primary"
          onClick={() => abrir()}
          disabled={ocupado}
        >
          <Link2 size={16} />
          {ocupado ? "Abrindo…" : "Conectar banco"}
        </Button>
      </div>
      {conexoes.length === 0 ? (
        <EmptyState className="grid gap-1 text-left">
          <span className="font-semibold text-fg">
            Seus lançamentos chegando sozinhos
          </span>
          <span>
            Conecte seu banco pelo Open Finance, o sistema do Banco Central.
            Você autoriza só a leitura, escolhe o que compartilhar e pode
            revogar quando quiser. A Caderneta nunca pede sua senha do banco.
          </span>
        </EmptyState>
      ) : (
        <div className="grid gap-2">
          {conexoes.map((c) => (
            <Linha key={c.id} c={c} reconectar={() => abrir(c.id)} />
          ))}
        </div>
      )}
    </section>
  );
}

function Linha({ c, reconectar }: { c: Conexao; reconectar: () => void }) {
  const { flash, atualizar, data } = useApp();
  const [ocupado, setOcupado] = useState<null | "sinc" | "remover">(null);
  const sit = situacao(c);
  const contas = data.contas.filter((x) => x.conexaoId === c.id);

  const sincronizar = async () => {
    setOcupado("sinc");
    try {
      const res = await fetch("/api/conexoes/sincronizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: c.id }),
      });
      const j = await res.json().catch(() => ({}));
      await atualizar();
      if (!res.ok) flash(j.erro ?? "Não foi possível atualizar agora");
      else if (!j.pronto)
        flash("O banco ainda está processando. Tente em instantes.");
      else
        flash(
          j.novos
            ? `${j.novos} lançamento${j.novos === 1 ? " novo" : "s novos"}`
            : j.pedido
              ? "Pedimos dados novos ao banco; eles chegam em alguns minutos"
              : "Tudo em dia",
        );
    } catch {
      flash("Sem conexão — tente de novo");
    } finally {
      setOcupado(null);
    }
  };

  const remover = async () => {
    if (
      !confirm(
        `Desconectar ${c.conector}? A autorização no Open Finance é revogada. As contas e os lançamentos já trazidos continuam na Caderneta.`,
      )
    )
      return;
    setOcupado("remover");
    try {
      const res = await fetch("/api/conexoes/remover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: c.id }),
      });
      const j = await res.json().catch(() => ({}));
      await atualizar();
      flash(
        res.ok
          ? `${c.conector} desconectado`
          : (j.erro ?? "Não foi possível desconectar"),
      );
    } catch {
      flash("Sem conexão — tente de novo");
    } finally {
      setOcupado(null);
    }
  };

  return (
    <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3.5">
      <span
        className="grid size-10 flex-none place-items-center overflow-hidden rounded-md bg-surface"
        style={c.cor ? { background: c.cor } : undefined}
        aria-hidden
      >
        {c.imagem ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.imagem} alt="" className="size-7 object-contain" />
        ) : (
          <Landmark size={18} />
        )}
      </span>
      <div className="mr-auto min-w-0">
        <div className="flex flex-wrap items-center gap-2 font-semibold">
          {c.conector}
          {sit.tipo === "atualizando" && <Tag size="sm">Atualizando…</Tag>}
          {sit.tipo === "acao" && (
            <Tag size="sm" variant="accent">
              Precisa de você
            </Tag>
          )}
        </div>
        <div className="text-xs text-neutral-700">
          {sit.tipo === "acao" || sit.tipo === "erro"
            ? sit.texto
            : `${contas.length} conta${contas.length === 1 ? "" : "s"} · ${quando(c.sincronizadaEm)}`}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {sit.tipo === "acao" ? (
          <Button size="sm" variant="primary" onClick={reconectar}>
            Reconectar
          </Button>
        ) : (
          <Button size="sm" onClick={sincronizar} disabled={!!ocupado}>
            <RefreshCw
              size={14}
              className={ocupado === "sinc" ? "animate-spin" : ""}
            />
            Atualizar
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={remover}
          disabled={!!ocupado}
          aria-label={`Desconectar ${c.conector}`}
        >
          <Unplug size={14} />
          Desconectar
        </Button>
      </div>
    </Card>
  );
}
