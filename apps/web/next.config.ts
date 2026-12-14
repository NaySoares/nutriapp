import type { NextConfig } from "next";

// Cabeçalhos de segurança (A4 do relatório de segurança).
//
// ATENÇÃO: com `output: "export"` o Next gera arquivos estáticos e NÃO
// emite estes cabeçalhos em produção — quem serve o export é o Caddy,
// e é o `docker/Caddyfile.prod` (produção) / `docker/Caddyfile` (dev)
// que aplica os mesmos cabeçalhos de verdade. Esta declaração é a
// segunda camada: vale quando o Next serve a aplicação ele mesmo
// (`next dev` local e um eventual `next start`), e mantém a política
// versionada junto do front. Ao mudar um valor aqui, mude nos
// Caddyfiles também (e vice-versa).
//
// CSP: o export estático do Next embute scripts inline no HTML (o
// payload RSC `self.__next_f.push(...)` e o script anti-flash de tema
// do layout) e o React usa estilos inline (`style={{...}}`). Sem
// servidor não há como usar nonce por requisição, então `script-src`
// e `style-src` precisam de `'unsafe-inline'` — sem isso o app não
// hidrata. O restante fica restrito à mesma origem: API em `/api`
// (mesma origem via Caddy/rewrites), imagens próprias + `data:`/
// `blob:` (preview da logo e downloads em PDF/CSV gerados no
// navegador), nenhuma fonte externa, nenhum objeto/plugin e nenhum
// enquadramento (`frame-ancestors 'none'` + `X-Frame-Options: DENY`).
// Em desenvolvimento o HMR do Next exige `'unsafe-eval'` e WebSocket.
const isDevelopment = process.env.NODE_ENV === "development";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDevelopment ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  // HSTS só fora de desenvolvimento: em HTTP o navegador ignora, mas
  // no localhost ele poderia fixar HTTPS e quebrar o dev. A camada
  // que vale em produção é a do Caddyfile.prod. Sem `preload`:
  // entrar na lista de preload é decisão do domínio, não do código.
  ...(isDevelopment
    ? []
    : [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]),
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
  trailingSlash: process.env.NODE_ENV !== "development",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

if (process.env.NODE_ENV === "development") {
  nextConfig.rewrites = async () => [
    { source: "/api/:path*", destination: "http://localhost:3001/:path*" }
  ];
}

export default nextConfig;
