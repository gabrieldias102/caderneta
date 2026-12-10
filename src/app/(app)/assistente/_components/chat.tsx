"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Plus, Sparkles, Square, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/layout";
import { Select } from "@/components/ui/form";
import { Tag } from "@/components/ui/tag";
import { cn } from "@/lib/cn";
import { useApp } from "@/lib/store";
import { TextoAssistente } from "./texto";

interface Mensagem {
  id: string;
  papel: "user" | "assistant";
  texto: string;
  erro?: boolean;
}
interface Resumo {
  id: string;
  titulo: string;
}

const SUGESTOES = [
  "Quanto gastei este mês?",
  "Onde estou gastando mais que no mês passado?",
  "Quanto ainda falta pagar das compras parceladas?",
  "Quanto gastei com delivery nos últimos 3 meses?",
];

const novoId = () => crypto.randomUUID();

export function Chat() {
  const { data, flash } = useApp();
  const [autorizado, setAutorizado] = useState(!!data.conta?.assistente);
  useEffect(() => {
    if (data.conta?.assistente) setAutorizado(true);
  }, [data.conta?.assistente]);

  const autorizar = async (permitir: boolean) => {
    const res = await fetch("/api/assistente/autorizacao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permitir }),
    }).catch(() => null);
    if (!res?.ok) return flash("Não foi possível salvar. Tente de novo.");
    setAutorizado(permitir);
    flash(permitir ? "Assistente ativado" : "Assistente desativado");
  };

  return (
    <>
      <PageHeader kicker="Pergunte sobre o seu dinheiro" title="Assistente" />
      {autorizado ? (
        <Conversa desativar={() => autorizar(false)} />
      ) : (
        <Autorizacao permitir={() => autorizar(true)} />
      )}
    </>
  );
}

function Autorizacao({ permitir }: { permitir: () => void }) {
  return (
    <Card className="grid max-w-2xl gap-3 p-6">
      <div className="flex items-center gap-2 font-semibold">
        <Sparkles size={18} /> Antes de começar
      </div>
      <p>
        O assistente responde perguntas como “quanto gastei com mercado em
        novembro?” consultando os seus lançamentos, contas, cartões, orçamentos
        e investimentos.
      </p>
      <p>
        Para isso, as partes dos seus dados necessárias para cada resposta
        (datas, descrições, valores, categorias e nomes das contas) e as suas
        perguntas são enviadas à <strong>Anthropic</strong>, empresa que fornece
        o modelo de IA Claude. Ela processa esses dados só para responder e não
        os usa para treinar modelos. As conversas ficam salvas na sua conta até
        você apagá-las.
      </p>
      <p className="text-sm text-neutral-700">
        O assistente só lê: não altera nada nem movimenta dinheiro, e não dá
        recomendação de investimento. Você pode desativá-lo quando quiser.
      </p>
      <div>
        <Button variant="primary" onClick={permitir}>
          Permitir e começar
        </Button>
      </div>
    </Card>
  );
}

function Conversa({ desativar }: { desativar: () => void }) {
  const { flash } = useApp();
  const [conversas, setConversas] = useState<Resumo[]>([]);
  const [atual, setAtual] = useState<string | undefined>();
  const [msgs, setMsgs] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [consultando, setConsultando] = useState<string | null>(null);
  const abortar = useRef<AbortController | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  const carregarLista = useCallback(async () => {
    const r = await fetch("/api/assistente").catch(() => null);
    if (r?.ok) setConversas((await r.json()).conversas);
  }, []);
  useEffect(() => {
    void carregarLista();
  }, [carregarLista]);
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs, consultando]);

  const abrir = async (id: string) => {
    if (enviando) return;
    if (!id) return nova();
    const r = await fetch(`/api/assistente?conversa=${id}`).catch(() => null);
    if (!r?.ok) return flash("Não foi possível abrir a conversa");
    setAtual(id);
    setMsgs((await r.json()).mensagens);
  };
  const nova = () => {
    if (enviando) return;
    setAtual(undefined);
    setMsgs([]);
  };
  const apagar = async () => {
    if (!atual || !confirm("Apagar esta conversa?")) return;
    const r = await fetch(`/api/assistente?conversa=${atual}`, {
      method: "DELETE",
    }).catch(() => null);
    if (!r?.ok) return flash("Não foi possível apagar");
    nova();
    void carregarLista();
  };

  const enviar = async (pergunta: string) => {
    pergunta = pergunta.trim();
    if (!pergunta || enviando) return;
    setTexto("");
    setEnviando(true);
    const idResp = novoId();
    setMsgs((m) => [
      ...m,
      { id: novoId(), papel: "user", texto: pergunta },
      { id: idResp, papel: "assistant", texto: "" },
    ]);
    const escrever = (f: (m: Mensagem) => Mensagem) =>
      setMsgs((ms) => ms.map((m) => (m.id === idResp ? f(m) : m)));
    const ctrl = new AbortController();
    abortar.current = ctrl;
    try {
      const res = await fetch("/api/assistente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversaId: atual, texto: pergunta }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        escrever((m) => ({
          ...m,
          texto: j.erro ?? "Não foi possível responder agora.",
          erro: true,
        }));
        return;
      }
      const leitor = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) break;
        buf += value;
        const linhas = buf.split("\n");
        buf = linhas.pop() ?? "";
        for (const l of linhas) {
          if (!l) continue;
          const ev = JSON.parse(l);
          if (ev.t === "conversa") {
            if (!atual) {
              setAtual(ev.id);
              setConversas((cs) => [
                { id: ev.id, titulo: pergunta.slice(0, 80) },
                ...cs.filter((c) => c.id !== ev.id),
              ]);
            }
          } else if (ev.t === "ferramenta") setConsultando(ev.rotulo);
          else if (ev.t === "texto") {
            setConsultando(null);
            escrever((m) => ({ ...m, texto: m.texto + ev.v }));
          } else if (ev.t === "erro")
            escrever((m) => ({
              ...m,
              texto: (m.texto ? m.texto + "\n\n" : "") + ev.mensagem,
              erro: !m.texto,
            }));
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        escrever((m) => ({
          ...m,
          texto: m.texto || "Sem conexão. Tente de novo.",
          erro: !m.texto,
        }));
    } finally {
      setEnviando(false);
      setConsultando(null);
      abortar.current = null;
    }
  };

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Conversas anteriores"
          className="min-w-0 flex-1 sm:max-w-sm"
          value={atual ?? ""}
          onChange={(e) => abrir(e.target.value)}
          disabled={enviando}
        >
          <option value="">Nova conversa</option>
          {conversas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.titulo}
            </option>
          ))}
        </Select>
        <Button size="sm" onClick={nova} disabled={enviando || !atual}>
          <Plus size={14} /> Nova
        </Button>
        {atual && (
          <IconButton
            label="Apagar esta conversa"
            onClick={apagar}
            disabled={enviando}
          >
            <Trash2 size={16} />
          </IconButton>
        )}
      </div>

      {msgs.length === 0 ? (
        <div className="grid gap-2">
          <p className="text-neutral-700">
            Pergunte sobre seus gastos, contas, faturas, orçamentos ou parcelas.
            Por exemplo:
          </p>
          <div className="flex flex-wrap gap-2">
            {SUGESTOES.map((s) => (
              <Button key={s} size="sm" onClick={() => enviar(s)}>
                {s}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-3" aria-live="polite">
          {msgs.map((m) =>
            m.papel === "user" ? (
              <div
                key={m.id}
                className="ml-auto max-w-[85%] rounded-lg bg-accent-100 px-4 py-2.5 whitespace-pre-line"
              >
                {m.texto}
              </div>
            ) : (
              <Card
                key={m.id}
                className={cn("p-4", m.erro && "text-neutral-700")}
              >
                {m.texto ? (
                  <TextoAssistente texto={m.texto} />
                ) : (
                  <span className="text-neutral-700">
                    {consultando ? `${consultando}…` : "Pensando…"}
                  </span>
                )}
                {m.texto && enviando && consultando && m === msgs.at(-1) && (
                  <Tag size="sm" className="mt-2">
                    {consultando}…
                  </Tag>
                )}
              </Card>
            ),
          )}
          <div ref={fim} />
        </div>
      )}

      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar(texto);
        }}
      >
        <textarea
          aria-label="Sua pergunta"
          className="border-border min-h-11 flex-1 resize-none rounded-md border bg-surface px-3 py-2.5"
          rows={1}
          maxLength={2000}
          placeholder="Pergunte algo sobre suas finanças"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void enviar(texto);
            }
          }}
        />
        {enviando ? (
          <IconButton
            type="button"
            label="Parar"
            onClick={() => abortar.current?.abort()}
          >
            <Square size={16} />
          </IconButton>
        ) : (
          <Button
            type="submit"
            size="icon"
            variant="primary"
            aria-label="Enviar"
            disabled={!texto.trim()}
          >
            <ArrowUp size={16} />
          </Button>
        )}
      </form>
      <p className="text-xs text-neutral-700">
        As respostas usam IA e podem conter erros: confira os números
        importantes nos seus lançamentos.{" "}
        <button type="button" className="underline" onClick={desativar}>
          Desativar o assistente
        </button>
      </p>
    </div>
  );
}
