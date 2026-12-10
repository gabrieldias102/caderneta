import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * CSP sem nonce, para manter as páginas estáticas. 'unsafe-inline' é necessário
 * para os scripts de hidratação do Next e os atributos style dos componentes.
 * O pdf.js roda num worker servido de /public e pode usar WebAssembly.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Logos dos bancos (Pluggy).
  "img-src 'self' blob: data: https://cdn.pluggy.ai",
  "font-src 'self'",
  "connect-src 'self' https://api.pluggy.ai",
  // Widget de conexão com bancos (Pluggy Connect) roda num iframe.
  "frame-src https://connect.pluggy.ai",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Há um package-lock.json na pasta do usuário; sem isso o Next adota a raiz errada.
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
