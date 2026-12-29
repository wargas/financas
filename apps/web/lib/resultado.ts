import "server-only";
import "@/lib/agendador";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { ErroDeUsuario } from "@financas/core/erros";

export type Resultado<T = unknown> = { ok: true; dados: T } | { ok: false; erro: string };

// ErroDeUsuario mora no core (@financas/core/erros), usado também sem o Next.
export { ErroDeUsuario };

/**
 * Executa uma server action e devolve o resultado como dado.
 * Em produção o Next esconde a mensagem de erros lançados, por isso não lançamos.
 */
export async function executar<T>(fn: () => Promise<T>): Promise<Resultado<T>> {
  try {
    return { ok: true, dados: await fn() };
  } catch (e) {
    unstable_rethrow(e); // redirect() / notFound() seguem o fluxo normal
    if (e instanceof ErroDeUsuario) return { ok: false, erro: e.message };
    if (e instanceof ZodError) {
      const issue = e.issues[0];
      return { ok: false, erro: issue ? `${issue.path.join(".")}: ${issue.message}` : "Dados inválidos" };
    }
    console.error(e);
    return { ok: false, erro: "Não foi possível salvar. Tente novamente." };
  }
}
