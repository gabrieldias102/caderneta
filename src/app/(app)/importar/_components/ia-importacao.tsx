"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Switch } from "@/components/ui/controls";
import { useApp } from "@/lib/store";

/** A IA na importação está permitida? (atualiza na hora ao ligar/desligar). */
export const useImportacaoIA = () => !!useApp().data.conta?.importacaoIA;

/** Liga/desliga a IA na importação, explicando o que vai para a Anthropic. */
export function IaImportacao() {
  const { set, flash } = useApp();
  const ligado = useImportacaoIA();
  const [ocupado, setOcupado] = useState(false);

  const alternar = async () => {
    setOcupado(true);
    try {
      const res = await fetch("/api/importar/autorizacao", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ permitir: !ligado }),
      });
      if (!res.ok) return flash("Não foi possível salvar agora");
      set((s) => ({
        ...s,
        conta: s.conta && { ...s.conta, importacaoIA: !ligado },
      }));
    } catch {
      flash("Sem conexão. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="grid gap-2 rounded-md border border-divider p-3">
      <div className="flex items-center gap-3">
        <Sparkles size={18} className="flex-none text-accent" aria-hidden />
        <div className="mr-auto text-md font-semibold">
          Usar IA para categorizar e ler PDFs
        </div>
        <Switch
          label="Usar IA para categorizar e ler PDFs"
          checked={ligado}
          onChange={() => !ocupado && void alternar()}
        />
      </div>
      <p className="text-xs text-pretty text-neutral-700">
        {ligado
          ? "Ligada. "
          : "Desligada: o arquivo é lido só no seu navegador. "}
        Com ela, a descrição e o valor dos lançamentos que as suas regras não
        resolveram vão para a IA (Claude, da Anthropic) sugerir a categoria. E,
        quando um PDF não puder ser lido aqui, o próprio PDF vai para a IA ler.
        Nada disso é guardado pela Anthropic para treinar modelos, e você revisa
        tudo antes de lançar.
      </p>
    </div>
  );
}
