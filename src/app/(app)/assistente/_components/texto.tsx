import { Fragment, type ReactNode } from "react";

/** **negrito** → <strong>. */
function inline(s: string): ReactNode[] {
  return s
    .split(/(\*\*[^*]+\*\*)/g)
    .map((p, i) =>
      p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
        <strong key={i}>{p.slice(2, -2)}</strong>
      ) : (
        <Fragment key={i}>{p}</Fragment>
      ),
    );
}

/**
 * Mostra a resposta do assistente: parágrafos, listas com "- " e negrito.
 * Nada de HTML vindo do modelo: só texto, montado em elementos React.
 */
export function TextoAssistente({ texto }: { texto: string }) {
  const blocos = texto.trim().split(/\n{2,}/);
  return (
    <div className="grid gap-2.5">
      {blocos.map((b, i) => {
        const linhas = b.split("\n");
        if (linhas.every((l) => /^\s*[-•*]\s+/.test(l)))
          return (
            <ul key={i} className="grid list-disc gap-1 pl-5">
              {linhas.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*[-•*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        return (
          <p key={i} className="whitespace-pre-line">
            {inline(b)}
          </p>
        );
      })}
    </div>
  );
}
