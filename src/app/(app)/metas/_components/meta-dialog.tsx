"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions, DialogHeader } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { maskValorBR, monthOf, parseValorBR } from "@/lib/format";
import { fimDoMes } from "@/lib/metas";
import { useApp } from "@/lib/store";
import type { Meta } from "@/lib/types";

const mascara = (v?: number) =>
  v ? maskValorBR(String(Math.round(v * 100))) : "";
const MANUAL = "";

/** Criar, editar ou excluir uma meta. */
export function MetaDialog({
  meta,
  onClose,
}: {
  meta?: Meta;
  onClose: () => void;
}) {
  const { data, set, flash, hoje } = useApp();
  const [nome, setNome] = useState(meta?.nome ?? "");
  const [alvo, setAlvo] = useState(mascara(meta?.alvo));
  const [prazo, setPrazo] = useState(meta?.prazo ? monthOf(meta.prazo) : "");
  const [vinculo, setVinculo] = useState(
    meta?.vinculo ? `${meta.vinculo.tipo}:${meta.vinculo.id}` : MANUAL,
  );
  const [inicial, setInicial] = useState("");

  const contas = data.contas.filter((c) => c.tipo === "conta");
  const invs = data.investimentos ?? [];
  const valorAlvo = alvo ? parseValorBR(alvo) : 0;
  const prazoOk = !prazo || prazo >= monthOf(hoje);
  const valid = !!nome.trim() && valorAlvo > 0 && prazoOk;

  const save = () => {
    if (!valid) return;
    const [tipo, id] = vinculo.split(":") as ["conta" | "investimento", string];
    const vi = parseValorBR(inicial || "0");
    const nova: Meta = {
      id: meta?.id ?? `meta${Date.now()}`,
      nome: nome.trim(),
      alvo: valorAlvo,
      ...(prazo ? { prazo: fimDoMes(prazo) } : {}),
      ...(vinculo ? { vinculo: { tipo, id } } : {}),
      aportes:
        meta?.aportes ??
        (!vinculo && vi > 0
          ? [{ id: `ap${Date.now()}`, data: hoje, valor: vi, inicial: true }]
          : []),
      criadaEm: meta?.criadaEm ?? hoje,
    };
    set((s) => ({
      ...s,
      metas: meta
        ? s.metas.map((m) => (m.id === meta.id ? nova : m))
        : [...s.metas, nova],
    }));
    onClose();
    flash(meta ? `Meta ${nova.nome} atualizada` : `Meta ${nova.nome} criada`);
  };

  const excluir = () => {
    if (!meta || !confirm(`Excluir a meta ${meta.nome} e os seus aportes?`))
      return;
    set((s) => ({ ...s, metas: s.metas.filter((m) => m.id !== meta.id) }));
    onClose();
    flash(`Meta ${meta.nome} excluída`);
  };

  return (
    <Dialog labelledBy="meta-title" onClose={onClose} onSubmit={save}>
      <DialogHeader
        kicker="Metas"
        title={meta ? "Editar meta" : "Nova meta"}
        titleId="meta-title"
        onClose={onClose}
      />
      <Field label="Nome" htmlFor="meta-nome">
        <Input
          id="meta-nome"
          required
          maxLength={80}
          placeholder="Ex.: Reserva de emergência"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
      </Field>
      <Field label="Quanto quer juntar" htmlFor="meta-alvo">
        <Input
          id="meta-alvo"
          required
          inputMode="numeric"
          placeholder="0,00"
          className="num"
          value={alvo}
          onChange={(e) => setAlvo(maskValorBR(e.target.value))}
        />
      </Field>
      <Field
        label="Até quando (opcional)"
        htmlFor="meta-prazo"
        hint={
          prazoOk
            ? "Com prazo, o app calcula quanto guardar por mês."
            : "Escolha este mês ou um mês futuro."
        }
      >
        <Input
          id="meta-prazo"
          type="month"
          min={monthOf(hoje)}
          value={prazo}
          aria-invalid={!prazoOk}
          onChange={(e) => setPrazo(e.target.value)}
        />
      </Field>
      <Field
        label="Onde o dinheiro fica"
        htmlFor="meta-vinculo"
        hint={
          vinculo
            ? "O valor guardado acompanha o saldo, sem precisar registrar aportes."
            : "Você registra cada aporte (ou retirada) na meta."
        }
      >
        <Select
          id="meta-vinculo"
          value={vinculo}
          onChange={(e) => setVinculo(e.target.value)}
        >
          <option value={MANUAL}>Registrar aportes à mão</option>
          {contas.length > 0 && (
            <optgroup label="Saldo de uma conta">
              {contas.map((c) => (
                <option key={c.id} value={`conta:${c.id}`}>
                  {c.nome}
                </option>
              ))}
            </optgroup>
          )}
          {invs.length > 0 && (
            <optgroup label="Saldo de um investimento">
              {invs.map((i) => (
                <option key={i.id} value={`investimento:${i.id}`}>
                  {i.nome}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </Field>
      {!meta && !vinculo && (
        <Field label="Já guardado (opcional)" htmlFor="meta-inicial">
          <Input
            id="meta-inicial"
            inputMode="numeric"
            placeholder="0,00"
            className="num"
            value={inicial}
            onChange={(e) => setInicial(maskValorBR(e.target.value))}
          />
        </Field>
      )}
      <DialogActions>
        {meta && (
          <Button variant="ghost" className="mr-auto" onClick={excluir}>
            <Trash2 size={16} />
            Excluir
          </Button>
        )}
        <Button onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={!valid}>
          Salvar
          <Check size={16} />
        </Button>
      </DialogActions>
    </Dialog>
  );
}
