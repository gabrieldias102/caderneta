"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/layout";

export function VerificarEmail({ token }: { token: string }) {
  const [estado, setEstado] = useState<"verificando" | "ok" | "erro">(
    token ? "verificando" : "erro",
  );
  const [msg, setMsg] = useState(
    "Link incompleto. Abra o link do e-mail inteiro.",
  );
  const feito = useRef(false);

  useEffect(() => {
    if (!token || feito.current) return;
    feito.current = true;
    fetch("/api/auth/verificar-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        if (res.ok) return setEstado("ok");
        const j = await res.json().catch(() => ({}));
        setMsg(j.erro ?? "Não foi possível confirmar.");
        setEstado("erro");
      })
      .catch(() => {
        setMsg("Sem conexão. Recarregue a página para tentar de novo.");
        setEstado("erro");
      });
  }, [token]);

  return (
    <Card className="grid gap-3" aria-live="polite">
      {estado === "verificando" && (
        <h1 className="text-2xl">Confirmando seu e-mail…</h1>
      )}
      {estado === "ok" && (
        <>
          <CircleCheck size={28} className="text-accent-700" />
          <h1 className="text-2xl">E-mail confirmado</h1>
          <p className="text-md text-neutral-700">
            Tudo certo. Se esquecer a senha, é por este e-mail que você recupera
            a conta.
          </p>
          <Link href="/" className="text-md">
            Ir para a Caderneta
          </Link>
        </>
      )}
      {estado === "erro" && (
        <>
          <TriangleAlert size={28} className="text-accent-700" />
          <h1 className="text-2xl">Não deu para confirmar</h1>
          <p className="text-md text-neutral-700">
            {msg} Você pode pedir um novo link pelo aviso no topo do app.
          </p>
          <Link href="/" className="text-md">
            Ir para a Caderneta
          </Link>
        </>
      )}
    </Card>
  );
}
