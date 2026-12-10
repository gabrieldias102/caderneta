"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Card, Kicker } from "@/components/ui/layout";

export function RedefinirForm({ token }: { token: string }) {
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (!token)
    return (
      <Card className="grid gap-3">
        <h1 className="text-2xl">Link incompleto</h1>
        <p className="text-md text-neutral-700">
          Abra o link do e-mail inteiro ou peça um novo.
        </p>
        <Link href="/esqueci-senha" className="text-md">
          Pedir um novo link
        </Link>
      </Card>
    );

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (senha !== confirma) return setErro("As senhas não são iguais");
    setErro(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/auth/redefinir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, senha }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErro(j.erro ?? "Algo deu errado. Tente de novo.");
        return;
      }
      window.location.href = "/";
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card>
      <form className="grid gap-3.5" onSubmit={enviar} noValidate>
        <div>
          <Kicker>Recuperar acesso</Kicker>
          <h1 className="mt-1 text-3xl">Nova senha</h1>
        </div>
        <Field
          label="Nova senha"
          htmlFor="senha"
          hint="Pelo menos 8 caracteres. Você vai sair dos outros aparelhos."
          hintId="senha-dica"
        >
          <Input
            id="senha"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            aria-describedby="senha-dica"
          />
        </Field>
        <Field label="Repita a nova senha" htmlFor="confirma">
          <Input
            id="confirma"
            type="password"
            autoComplete="new-password"
            required
            value={confirma}
            onChange={(e) => setConfirma(e.target.value)}
          />
        </Field>
        {erro && (
          <FormError>
            {erro}
            {erro.includes("Peça um novo") && (
              <>
                {" "}
                <Link href="/esqueci-senha">Pedir agora</Link>
              </>
            )}
          </FormError>
        )}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          disabled={enviando || senha.length < 8 || !confirma}
        >
          {enviando ? "Aguarde…" : "Salvar e entrar"}
          <ArrowRight size={16} />
        </Button>
      </form>
    </Card>
  );
}
