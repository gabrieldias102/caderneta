"use client";

import Link from "next/link";
import { useState } from "react";
import { MailWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions, DialogHeader } from "@/components/ui/dialog";
import { NOMES_DOCUMENTOS } from "@/lib/documentos";
import { useApp } from "@/lib/store";

const ROTAS = { termos: "/termos", privacidade: "/privacidade" } as const;

/** Faixa de e-mail não confirmado e diálogo de termos atualizados. */
export function AvisoConta() {
  const { data, set, flash } = useApp();
  const conta = data.conta;
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [aceitando, setAceitando] = useState(false);
  const [erroAceite, setErroAceite] = useState(false);
  if (!conta) return null;

  const reenviar = async () => {
    setEnviando(true);
    try {
      const res = await fetch("/api/auth/verificar-email/reenviar", {
        method: "POST",
      });
      const j = await res.json().catch(() => ({}));
      if (j.jaVerificado) {
        set((s) => ({ ...s, conta: { ...s.conta!, emailVerificado: true } }));
        return;
      }
      if (!res.ok) return flash(j.erro ?? "Não foi possível enviar agora");
      setEnviado(true);
    } catch {
      flash("Sem conexão — tente de novo");
    } finally {
      setEnviando(false);
    }
  };

  const pend = conta.documentosPendentes;
  const aceitar = async () => {
    setAceitando(true);
    setErroAceite(false);
    try {
      const res = await fetch("/api/consentimentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentos: pend }),
      });
      if (!res.ok) throw new Error();
      set((s) => ({ ...s, conta: { ...s.conta!, documentosPendentes: [] } }));
    } catch {
      setErroAceite(true);
    } finally {
      setAceitando(false);
    }
  };

  return (
    <>
      {!conta.emailVerificado && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-divider bg-card px-3.5 py-2.5 text-md"
        >
          <MailWarning size={18} className="flex-none text-accent-700" />
          <span className="mr-auto min-w-0">
            {enviado
              ? `Enviamos um link para ${data.email}. Confira também o spam.`
              : `Confirme seu e-mail (${data.email}) para conseguir recuperar a conta se esquecer a senha.`}
          </span>
          {!enviado && (
            <Button size="sm" onClick={reenviar} disabled={enviando}>
              {enviando ? "Enviando…" : "Enviar link"}
            </Button>
          )}
        </div>
      )}
      {pend.length > 0 && (
        <Dialog labelledBy="docs-titulo" role="alertdialog">
          <DialogHeader
            kicker="Atualização"
            title="Atualizamos nossos documentos"
            titleId="docs-titulo"
          />
          <p className="text-md text-neutral-700">
            Para continuar usando a Caderneta, leia e aceite{" "}
            {pend.map((d, i) => (
              <span key={d}>
                {i > 0 && " e "}a{" "}
                <Link href={ROTAS[d]} target="_blank">
                  {NOMES_DOCUMENTOS[d]}
                </Link>
              </span>
            ))}
            . Você pode exportar seus dados ou excluir a conta a qualquer
            momento em Configurações › Conta.
          </p>
          {erroAceite && (
            <p role="alert" className="text-sm text-accent-700">
              Não foi possível salvar. Tente de novo.
            </p>
          )}
          <DialogActions>
            <Button variant="primary" onClick={aceitar} disabled={aceitando}>
              {aceitando ? "Salvando…" : "Li e aceito"}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
