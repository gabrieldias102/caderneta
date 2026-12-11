import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { tokensEmail } from "@/db/schema";

/* ── Envio ───────────────────────────────────────────────────────────────── */

/**
 * Envia um e-mail pela API da Resend. Sem `RESEND_API_KEY` (desenvolvimento),
 * só escreve no log do servidor: o link aparece no terminal do `npm run dev`.
 */
export async function enviarEmail(msg: {
  para: string;
  assunto: string;
  texto: string;
  html: string;
}): Promise<boolean> {
  const chave = process.env.RESEND_API_KEY;
  if (!chave) {
    if (process.env.NODE_ENV === "production")
      console.error("RESEND_API_KEY não configurada: e-mail não enviado");
    else
      console.info(
        `\n[e-mail não enviado: sem RESEND_API_KEY]\nPara: ${msg.para}\nAssunto: ${msg.assunto}\n\n${msg.texto}\n`,
      );
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${chave}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM ?? "Caderneta <onboarding@resend.dev>",
        to: [msg.para],
        subject: msg.assunto,
        text: msg.texto,
        html: msg.html,
      }),
    });
    if (!res.ok) {
      console.error("envio de e-mail falhou", res.status, await res.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error("envio de e-mail falhou", e);
    return false;
  }
}

/**
 * Endereço público do app para os links dos e-mails. Em produção vem de
 * `APP_URL`, nunca do cabeçalho Host: um Host forjado mandaria o link de
 * redefinição de senha para outro domínio.
 */
export function urlDoApp(req: Request): string {
  const env = process.env.APP_URL?.replace(/\/+$/, "");
  if (env) return env;
  if (process.env.NODE_ENV === "production")
    throw new Error("APP_URL não configurada");
  return new URL(req.url).origin;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** E-mail simples: saudação, um parágrafo, um botão e o link em texto. */
export function modelo(o: {
  nome: string;
  paragrafo: string;
  botao: string;
  link: string;
  rodape: string;
}) {
  const texto = `Olá, ${o.nome}!\n\n${o.paragrafo}\n\n${o.botao}: ${o.link}\n\n${o.rodape}\n\n— Caderneta`;
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:system-ui,sans-serif;color:#2b2522;background:#faf6f1;padding:24px">
<div style="max-width:480px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<p style="font-size:18px;margin:0 0 12px">Olá, ${esc(o.nome)}!</p>
<p style="line-height:1.5">${esc(o.paragrafo)}</p>
<p style="margin:24px 0"><a href="${esc(o.link)}" style="background:#b4532a;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(o.botao)}</a></p>
<p style="font-size:13px;color:#6b625c;line-height:1.5">Se o botão não funcionar, copie e cole este endereço no navegador:<br>${esc(o.link)}</p>
<p style="font-size:13px;color:#6b625c;line-height:1.5">${esc(o.rodape)}</p>
</div></body></html>`;
  return { texto, html };
}

/** E-mail com uma lista de itens (título e texto) e um botão. */
export function modeloLista(o: {
  nome: string;
  intro: string;
  itens: { titulo: string; texto: string }[];
  botao: string;
  link: string;
  rodape: string;
}) {
  const texto = `Olá, ${o.nome}!\n\n${o.intro}\n\n${o.itens.map((i) => `• ${i.titulo}\n  ${i.texto}`).join("\n\n")}\n\n${o.botao}: ${o.link}\n\n${o.rodape}\n\n— Caderneta`;
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:system-ui,sans-serif;color:#2b2522;background:#faf6f1;padding:24px">
<div style="max-width:480px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<p style="font-size:18px;margin:0 0 12px">Olá, ${esc(o.nome)}!</p>
<p style="line-height:1.5">${esc(o.intro)}</p>
${o.itens.map((i) => `<div style="border-left:3px solid #b4532a;padding:4px 0 4px 12px;margin:14px 0"><p style="margin:0;font-weight:600">${esc(i.titulo)}</p><p style="margin:4px 0 0;line-height:1.5;color:#4a423d">${esc(i.texto)}</p></div>`).join("\n")}
<p style="margin:24px 0"><a href="${esc(o.link)}" style="background:#b4532a;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(o.botao)}</a></p>
<p style="font-size:13px;color:#6b625c;line-height:1.5">${esc(o.rodape)}</p>
</div></body></html>`;
  return { texto, html };
}

/* ── Tokens de uso único ─────────────────────────────────────────────────── */

type TipoToken = "verificar" | "redefinir";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Cria um token de uso único e invalida os anteriores do mesmo tipo. Devolve o token em claro (vai só no e-mail). */
export async function criarToken(
  userId: string,
  tipo: TipoToken,
  validadeMs: number,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await tx
      .update(tokensEmail)
      .set({ usadoEm: new Date() })
      .where(
        and(
          eq(tokensEmail.userId, userId),
          eq(tokensEmail.tipo, tipo),
          isNull(tokensEmail.usadoEm),
        ),
      );
    await tx.insert(tokensEmail).values({
      id: sha256(token),
      userId,
      tipo,
      expiresAt: new Date(Date.now() + validadeMs),
    });
  });
  return token;
}

/** Marca o token como usado e devolve o usuário; null se inválido, vencido ou já usado. */
export async function consumirToken(
  token: string,
  tipo: TipoToken,
): Promise<string | null> {
  if (!token || token.length > 100) return null;
  const [r] = await db
    .update(tokensEmail)
    .set({ usadoEm: new Date() })
    .where(
      and(
        eq(tokensEmail.id, sha256(token)),
        eq(tokensEmail.tipo, tipo),
        isNull(tokensEmail.usadoEm),
        gt(tokensEmail.expiresAt, new Date()),
      ),
    )
    .returning({ userId: tokensEmail.userId });
  return r?.userId ?? null;
}

/* ── E-mails do app ──────────────────────────────────────────────────────── */

export async function enviarVerificacao(
  req: Request,
  user: { id: string; nome: string; email: string },
) {
  const token = await criarToken(user.id, "verificar", 7 * 86400_000);
  const link = `${urlDoApp(req)}/verificar-email?token=${token}`;
  return enviarEmail({
    para: user.email,
    assunto: "Confirme seu e-mail na Caderneta",
    ...modelo({
      nome: user.nome,
      paragrafo:
        "Confirme que este e-mail é seu. Ele é o caminho para recuperar a conta se você esquecer a senha.",
      botao: "Confirmar e-mail",
      link,
      rodape:
        "O link vale por 7 dias. Se você não criou uma conta na Caderneta, ignore esta mensagem.",
    }),
  });
}

export async function enviarRedefinicao(
  req: Request,
  user: { id: string; nome: string; email: string },
) {
  const token = await criarToken(user.id, "redefinir", 60 * 60_000);
  const link = `${urlDoApp(req)}/redefinir-senha?token=${token}`;
  return enviarEmail({
    para: user.email,
    assunto: "Redefinir sua senha da Caderneta",
    ...modelo({
      nome: user.nome,
      paragrafo:
        "Recebemos um pedido para redefinir a senha da sua conta. Para escolher uma nova senha, use o botão abaixo.",
      botao: "Escolher nova senha",
      link,
      rodape:
        "O link vale por 1 hora e só pode ser usado uma vez. Se não foi você quem pediu, ignore esta mensagem: sua senha continua a mesma.",
    }),
  });
}
