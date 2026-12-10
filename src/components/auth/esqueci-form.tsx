"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Card, Kicker } from "@/components/ui/layout";

export function EsqueciForm() {
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/auth/esqueci", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErro(j.erro ?? "Algo deu errado. Tente de novo.");
        return;
      }
      setEnviado(true);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  if (enviado)
    return (
      <Card className="grid gap-3.5">
        <MailCheck size={28} className="text-accent-700" />
        <h1 className="text-2xl">Confira seu e-mail</h1>
        <p className="text-md text-neutral-700">
          Se existir uma conta com <strong>{email}</strong>, enviamos um link
          para escolher uma nova senha. Ele vale por 1 hora. Não chegou? Veja a
          caixa de spam.
        </p>
        <Link href="/entrar" className="text-md">
          Voltar para entrar
        </Link>
      </Card>
    );

  return (
    <Card>
      <form className="grid gap-3.5" onSubmit={enviar} noValidate>
        <div>
          <Kicker>Recuperar acesso</Kicker>
          <h1 className="mt-1 text-3xl">Esqueci minha senha</h1>
        </div>
        <p className="text-md text-neutral-700">
          Informe o e-mail da sua conta. Vamos mandar um link para você escolher
          uma nova senha.
        </p>
        <Field label="E-mail" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        {erro && <FormError>{erro}</FormError>}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          disabled={enviando || !email}
        >
          {enviando ? "Aguarde…" : "Enviar link"}
          <ArrowRight size={16} />
        </Button>
        <div className="text-center text-md text-neutral-700">
          Lembrou? <Link href="/entrar">Entrar</Link>
        </div>
      </form>
    </Card>
  );
}
