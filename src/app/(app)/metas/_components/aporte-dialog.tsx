"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Segmented } from "@/components/ui/controls";
import { Dialog, DialogActions, DialogHeader } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { brl, fmtDFull, maskValorBR, parseValorBR } from "@/lib/format";
import { useApp } from "@/lib/store";
import type { Meta } from "@/lib/types";

/** Registrar um aporte ou uma retirada, e ver/apagar os anteriores. */
export function AporteDialog({
  meta,
  onClose,
}: {
  meta: Meta;
  onClose: () => void;
}) {
  const { data, set, flash, hoje } = useApp();
  // Lê a versão atual (apagar um aporte atualiza a lista na hora).
  const atual = data.metas.find((m) => m.id === meta.id) ?? meta;
  const [tipo, setTipo] = useState<"aporte" | "retirada">("aporte");
  const [valor, setValor] = useState("");
  const [dia, setDia] = useState(hoje);
  const v = valor ? parseValorBR(valor) : 0;
  const valid = v > 0 && !!dia && dia <= hoje;

  const mudar = (aportes: Meta["aportes"]) =>
    set((s) => ({
      ...s,
      metas: s.metas.map((m) => (m.id === meta.id ? { ...m, aportes } : m)),
    }));

  const save = () => {
    if (!valid) return;
    mudar(
      [
        ...atual.aportes,
        {
          id: `ap${Date.now()}`,
          data: dia,
          valor: tipo === "aporte" ? v : -v,
        },
      ].sort((a, b) => a.data.localeCompare(b.data)),
    );
    onClose();
    flash(
      tipo === "aporte"
        ? `${brl(v)} guardados em ${meta.nome}`
        : `Retirada de ${brl(v)} registrada`,
    );
  };

  const recentes = [...atual.aportes].reverse().slice(0, 6);

  return (
    <Dialog labelledBy="aporte-title" onClose={onClose} onSubmit={save}>
      <DialogHeader
        kicker={meta.nome}
        title="Registrar movimento"
        titleId="aporte-title"
        onClose={onClose}
      />
      <Field label="Tipo">
        <Segmented
          name="aporte-tipo"
          stretch
          value={tipo}
          onChange={setTipo}
          options={[
            ["aporte", "Guardei"],
            ["retirada", "Tirei"],
          ]}
        />
      </Field>
      <Field label="Valor" htmlFor="aporte-valor">
        <Input
          id="aporte-valor"
          required
          autoFocus
          inputMode="numeric"
          placeholder="0,00"
          className="num"
          value={valor}
          onChange={(e) => setValor(maskValorBR(e.target.value))}
        />
      </Field>
      <Field label="Data" htmlFor="aporte-data">
        <Input
          id="aporte-data"
          type="date"
          max={hoje}
          value={dia}
          onChange={(e) => setDia(e.target.value)}
        />
      </Field>
      {recentes.length > 0 && (
        <div className="grid gap-1">
          <div className="text-xs text-neutral-700">Últimos movimentos</div>
          {recentes.map((a) => (
            <div
              key={a.id}
              className="flex items-center gap-2 border-b border-divider py-1 text-sm"
            >
              <span className="mr-auto">{fmtDFull(a.data)}</span>
              <span className="num">
                {a.valor < 0 ? "− " : "+ "}
                {brl(Math.abs(a.valor))}
              </span>
              <IconButton
                label={`Apagar movimento de ${fmtDFull(a.data)}`}
                onClick={() =>
                  mudar(atual.aportes.filter((x) => x.id !== a.id))
                }
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          ))}
        </div>
      )}
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={!valid}>
          Salvar
          <Check size={16} />
        </Button>
      </DialogActions>
    </Dialog>
  );
}
