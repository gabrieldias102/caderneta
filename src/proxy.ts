import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "cad_session";
/** Só para quem não está logado (quem está logado vai para o início). */
const PUBLICAS = ["/entrar", "/cadastro", "/esqueci-senha"];
/** Abertas para todos: links de e-mail e documentos legais. */
const LIVRES = [
  "/redefinir-senha",
  "/verificar-email",
  "/privacidade",
  "/termos",
];

/**
 * Checagem otimista: só olha se o cookie existe. A validação real da sessão
 * acontece nas rotas da API (src/server/http.ts).
 */
export function proxy(req: NextRequest) {
  const logado = req.cookies.has(SESSION_COOKIE);
  const caminho = req.nextUrl.pathname;
  if (LIVRES.some((p) => caminho.startsWith(p))) return NextResponse.next();
  const publica = PUBLICAS.some((p) => caminho.startsWith(p));
  if (!logado && !publica) {
    const url = new URL("/entrar", req.url);
    if (caminho !== "/") url.searchParams.set("volta", caminho);
    return NextResponse.redirect(url);
  }
  if (logado && publica) return NextResponse.redirect(new URL("/", req.url));
  return NextResponse.next();
}

export const config = {
  // Não roda na API, nos arquivos do Next nem nos arquivos de public/. Lista as
  // extensões explicitamente: um padrão genérico ".*\\..*" deixava as páginas de fora.
  matcher: [
    "/((?!api|_next/static|_next/image|.*\\.(?:svg|png|ico|csv|ofx|mjs|webmanifest)$).*)",
  ],
};
