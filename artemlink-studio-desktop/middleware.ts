import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const lanMode = process.env.ARTEMLINK_LAN_MODE === "1";
  if (lanMode) {
    const hostHeader = request.headers.get("host") || "";
    let hostname = "";
    try { hostname = new URL("http://" + hostHeader).hostname.toLowerCase(); } catch {}
    const isLoopbackHost = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
    const path = request.nextUrl.pathname;
    const method = request.method.toUpperCase();
    const ownerOnly = path.startsWith("/api/admin/") || path === "/api/auth/setup" || path === "/api/auth/login" || path === "/api/auth/logout" || path === "/api/auth/password" || path === "/api/auth/me" || (path === "/api/orders" && method === "GET") || (/^\\/api\\/orders\\/[^/]+$/.test(path) && method === "PATCH") || (/^\\/api\\/orders\\/[^/]+\\/payment$/.test(path) && method === "PATCH") || (/^\\/api\\/orders\\/[^/]+\\/contract$/.test(path) && method === "PUT") || (/^\\/api\\/orders\\/[^/]+\\/versions$/.test(path) && method === "POST") || path === "/api/settings/upload-destination" || (path === "/api/socials" && method === "PUT") || (path === "/api/support" && method === "GET");
    if (ownerOnly && !isLoopbackHost) return NextResponse.json({ error: "Управление доступно только с компьютера, на котором запущен сервер." }, { status: 403 });
    if (path === "/api/auth/setup") return NextResponse.json({ error: "Первичную настройку владельца нужно выполнить локально на компьютере сервера." }, { status: 403 });
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...bytes));

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders }
  });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)'
    }
  ]
};
