import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Checagem otimista (só cookie). Valide a sessão de fato nas páginas/rotas com auth.api.getSession.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // /api/v1 (app iOS) usa token Bearer e valida a sessão na própria rota; /api/mcp
  // confere o token do OAuth, e /.well-known é a descoberta pública do OAuth.
  matcher: [
    "/((?!api/auth|api/v1|api/mcp|\\.well-known|login|_next/static|_next/image|favicon.ico).*)",
  ],
};
