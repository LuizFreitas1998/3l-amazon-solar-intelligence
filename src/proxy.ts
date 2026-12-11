import { NextResponse, type NextRequest } from "next/server";

/** Verificação otimista: sem cookie de sessão, envia para o login. A validação real ocorre no servidor. */
export function proxy(req: NextRequest) {
  const temSessao = req.cookies.has("solar_sessao");
  if (!temSessao && !req.nextUrl.pathname.startsWith("/login")) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/saude|_next/static|_next/image|favicon.ico|logo.svg|icon.svg|manifest.webmanifest).*)"],
};
