"use client";

import { useCallback, useState } from "react";
import { useApp } from "@/lib/store";

/** Chamadas à API de agentes e avisos, atualizando os dados em seguida. */
export function useAgentesApi() {
  const { atualizar, flash } = useApp();
  const [ocupado, setOcupado] = useState<string | null>(null);

  const chamar = useCallback(
    async (
      chave: string,
      url: string,
      method: "POST" | "PATCH" | "DELETE",
      body?: unknown,
    ): Promise<{ avisos?: number } | null> => {
      setOcupado(chave);
      try {
        const res = await fetch(url, {
          method,
          headers: body ? { "content-type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        });
        const j = await res.json().catch(() => ({}));
        await atualizar();
        if (!res.ok) {
          flash(j.erro ?? "Não foi possível salvar agora");
          return null;
        }
        return j;
      } catch {
        flash("Sem conexão. Tente de novo.");
        return null;
      } finally {
        setOcupado(null);
      }
    },
    [atualizar, flash],
  );

  return { chamar, ocupado };
}

/** Marca avisos como lidos sem bloquear a navegação. */
export function useMarcarLidos() {
  const { atualizar } = useApp();
  return useCallback(
    (quais: { ids: string[] } | { todos: true }) =>
      fetch("/api/avisos", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quais),
      })
        .then(() => atualizar())
        .catch(() => {}),
    [atualizar],
  );
}
