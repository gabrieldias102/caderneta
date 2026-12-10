"use client";

import { useCallback, useState } from "react";
import { useApp } from "@/lib/store";

interface ItemPluggy {
  id: string;
}

/**
 * Abre o widget da Pluggy (Open Finance). Sem `itemId`, conecta um banco
 * novo; com `itemId`, reconecta ou renova a autorização de uma conexão.
 */
export function useConectarBanco() {
  const { flash, atualizar, data } = useApp();
  const [ocupado, setOcupado] = useState(false);

  const abrir = useCallback(
    async (itemId?: string) => {
      setOcupado(true);
      try {
        const res = await fetch("/api/conexoes/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(itemId ? { itemId } : {}),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          flash(j.erro ?? "Não foi possível iniciar a conexão");
          setOcupado(false);
          return;
        }
        // Carrega o SDK só quando alguém vai conectar.
        const { PluggyConnect } = await import("pluggy-connect-sdk");
        const escuro =
          document.documentElement.dataset.theme === "dark" ||
          (!document.documentElement.dataset.theme &&
            matchMedia("(prefers-color-scheme: dark)").matches);
        const widget = new PluggyConnect({
          connectToken: j.accessToken,
          includeSandbox: !!j.sandbox,
          ...(itemId ? { updateItem: itemId } : {}),
          language: "pt",
          theme: escuro ? "dark" : "light",
          onSuccess: async ({ item }: { item: ItemPluggy }) => {
            flash("Banco conectado — trazendo seus lançamentos…");
            const r = await fetch("/api/conexoes", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ itemId: item.id }),
            }).catch(() => null);
            const k = r ? await r.json().catch(() => ({})) : {};
            await atualizar();
            if (!r || !r.ok)
              flash(k.erro ?? "Não foi possível registrar a conexão");
            else if (k.pronto)
              flash(
                k.novos
                  ? `${k.novos} lançamento${k.novos === 1 ? "" : "s"} trazido${k.novos === 1 ? "" : "s"} do banco`
                  : "Conexão atualizada",
              );
            else
              flash(
                "O banco ainda está enviando os dados. Eles aparecem em instantes.",
              );
          },
          onError: (e: { message: string }) => {
            console.warn("Pluggy Connect", e);
          },
          onClose: () => setOcupado(false),
        });
        await widget.init();
      } catch (e) {
        console.error(e);
        flash("Não foi possível abrir a conexão com o banco");
        setOcupado(false);
      }
    },
    [flash, atualizar],
  );

  return { abrir, ocupado, total: data.conexoes?.length ?? 0 };
}
