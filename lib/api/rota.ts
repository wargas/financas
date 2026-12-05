import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { auth } from "@/lib/auth";
import { ErroDeUsuario } from "@/lib/resultado";

type Usuario = { id: string; name: string; email: string };
type Contexto<P> = { req: NextRequest; user: Usuario; params: P };

/**
 * Envolve um handler da API JSON (/api/v1, usada pelo app iOS):
 * exige sessão (token Bearer ou cookie) e converte erros em respostas JSON
 * `{ erro }` — 400 para erros de validação/usuário, 401 sem sessão, 500 no resto.
 */
export function rota<P = Record<string, never>>(handler: (ctx: Contexto<P>) => Promise<unknown>) {
  return async (req: NextRequest, segmento: { params: Promise<P> }) => {
    try {
      const session = await auth.api.getSession({ headers: req.headers });
      if (!session) return NextResponse.json({ erro: "Sessão expirada. Entre novamente." }, { status: 401 });
      const dados = await handler({ req, user: session.user, params: await segmento.params });
      return dados === undefined ? new NextResponse(null, { status: 204 }) : NextResponse.json(dados);
    } catch (e) {
      if (e instanceof ErroDeUsuario) return NextResponse.json({ erro: e.message }, { status: 400 });
      if (e instanceof ZodError) {
        const issue = e.issues[0];
        const erro = issue ? `${issue.path.join(".") || "dados"}: ${issue.message}` : "Dados inválidos";
        return NextResponse.json({ erro }, { status: 400 });
      }
      console.error(e);
      return NextResponse.json({ erro: "Erro no servidor. Tente novamente." }, { status: 500 });
    }
  };
}

/** Corpo JSON da requisição (objeto vazio se não houver). */
export async function corpo(req: NextRequest): Promise<unknown> {
  const texto = await req.text();
  if (!texto) return {};
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErroDeUsuario("JSON inválido");
  }
}

export const numeroId = (v: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ErroDeUsuario("Id inválido");
  return n;
};
