"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { cn } from "@/lib/cn";
import { ParseError } from "@/lib/import/parsers";
import { aplicarSugestoes, paraCategorizar } from "@/lib/import/ia";
import { ajustarSinal, montarRevisao } from "@/lib/import/pipeline";
import { lerArquivo } from "@/lib/import/read";
import { useApp, type ImpState } from "@/lib/store";
import type { ItemRevisao } from "@/lib/types";

const STAGES = (ia: boolean): [string, string][] => [
  ["Lendo o arquivo", "PDF, OFX ou CSV → texto estruturado"],
  ["Encontrando lançamentos", "Datas, valores, parcelas e Pix"],
  [
    "Sugerindo categorias",
    ia
      ? "Regras suas primeiro, depois o histórico, e a IA para o que sobrar"
      : "Regras suas primeiro, depois a sugestão automática",
  ],
  ["Checando duplicatas", "Comparando com importações anteriores"],
];

/** Erro de uma rota da IA, com a mensagem que ela devolveu. */
async function postarIA<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { method: "POST", ...init });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ParseError(j.erro ?? "A IA não respondeu agora.");
  return j as T;
}

/** Etapa 2: lê o arquivo de verdade enquanto anima o progresso. */
export function ProcessingStep() {
  const { data, imp, setImp, resetImp, flash } = useApp();
  const ia = !!data.conta?.importacaoIA;
  const result = useRef<{ rows?: ItemRevisao[]; error?: string }>({});
  const destino = data.contas.find((c) => c.id === imp.dest)!;

  // Leitura real do arquivo, em paralelo com a animação.
  // Começa uma vez só: em desenvolvimento o React roda o efeito duas vezes, e
  // cada leitura com IA gasta um pedido da cota. O resultado vai para um ref,
  // que a segunda execução do efeito também enxerga.
  const iniciou = useRef(false);
  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;
    result.current = {};
    (async () => {
      try {
        const arquivo = imp.file!.obj!;
        const lido = await lerArquivo(arquivo, data.contas, destino);
        let brutas = lido.rows;
        if (lido.semLancamentos) {
          if (!ia)
            throw new ParseError(
              "Não consegui ler os lançamentos deste PDF aqui. Ligue a IA na importação para ela ler o PDF, ou use OFX/CSV se o banco oferecer.",
            );
          const corpo = new FormData();
          corpo.append("arquivo", arquivo);
          const r = await postarIA<{ tipo: string; rows: typeof brutas }>(
            "/api/importar/pdf",
            { body: corpo },
          );
          if (r.tipo === "outro")
            throw new ParseError(
              "Este PDF não parece um extrato ou uma fatura.",
            );
          brutas = r.rows;
        }
        const rows = ajustarSinal(brutas, destino);
        if (!rows.length)
          throw new ParseError("Nenhum lançamento encontrado no arquivo");
        let revisao = montarRevisao(rows, {
          contaId: destino.id,
          regras: data.regras,
          lancamentos: data.lancamentos,
          contas: data.contas,
        });
        const pedir = ia ? paraCategorizar(revisao) : [];
        if (pedir.length) {
          // Se a IA falhar, segue com as sugestões locais.
          try {
            const { sugestoes } = await postarIA<{
              sugestoes: Parameters<typeof aplicarSugestoes>[1];
            }>("/api/importar/categorizar", {
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ itens: pedir }),
            });
            revisao = aplicarSugestoes(
              revisao,
              sugestoes,
              new Set(data.categorias.map((c) => c.id)),
            );
          } catch (e) {
            flash(
              e instanceof ParseError
                ? `${e.message} Usei só as sugestões locais.`
                : "A IA não respondeu. Usei só as sugestões locais.",
            );
          }
        }
        result.current.rows = revisao;
      } catch (e) {
        result.current.error =
          e instanceof ParseError
            ? e.message
            : "Não foi possível ler este arquivo.";
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setInterval(() => {
      setImp((i: ImpState) => {
        if (i.step !== "processing") return {};
        const r = result.current;
        if (r.error) return { step: "upload", progress: 0, error: r.error };
        const p = Math.min(r.rows ? 100 : 96, i.progress + 3);
        if (p >= 100 && r.rows)
          return { step: "review", progress: 100, rows: r.rows };
        return { progress: p };
      });
    }, 90);
    return () => clearInterval(id);
  }, [setImp]);

  const stNow = Math.min(3, Math.floor(imp.progress / 25));
  return (
    <div className="grid max-w-140 gap-5">
      <div className="text-md text-neutral-700">
        {imp.file?.name} → {destino?.nome}
      </div>
      <div
        className="text-[72px] leading-none font-extrabold tracking-[-.04em] num"
        aria-live="polite"
      >
        {imp.progress}
        <span className="text-accent">%</span>
      </div>
      {ia && imp.progress >= 96 && (
        <div className="text-sm text-neutral-700" aria-live="polite">
          Esperando a IA… um PDF pode levar até um minuto.
        </div>
      )}
      <ProgressBar
        value={imp.progress}
        className="h-1.5"
        fillClassName="bg-accent transition-[width] duration-120 ease-linear"
      />
      <div className="border-t border-divider">
        {STAGES(ia).map(([l, sub], i) => {
          const done = i < stNow || imp.progress >= 100,
            act = i === stNow && !done;
          return (
            <div
              key={l}
              className={cn(
                "grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3 border-b border-divider py-3",
                !done && !act && "text-neutral-600",
              )}
            >
              <div
                className={cn(
                  "grid size-5 place-items-center rounded-[7px] text-canvas",
                  done
                    ? "bg-fg"
                    : act
                      ? "animate-blink bg-accent"
                      : "bg-neutral-300",
                )}
              >
                {done && <Check size={14} strokeWidth={3} />}
              </div>
              <div>
                <div className="text-md font-semibold">{l}</div>
                <div className="text-xs text-neutral-700">{sub}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div>
        <Button onClick={resetImp}>Cancelar</Button>
      </div>
    </div>
  );
}
