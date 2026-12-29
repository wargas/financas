import { corpo, numeroId, rota } from "@/lib/api/rota";
import { excluirLancamento, salvarLancamento } from "@financas/core/lancamentos/servico";
import type { LancamentoInput } from "@financas/core/lancamentos/tipos";

/** Edita lançamento: corpo = LancamentoInput (`aplicarNaSerie` opcional). */
export const PUT = rota<{ id: string }>(async ({ req, user, params }) => {
  const input = (await corpo(req)) as LancamentoInput;
  await salvarLancamento(user.id, { ...input, id: numeroId(params.id) });
});

/** Exclui (`?escopo=proximos` também apaga as próximas parcelas da série). */
export const DELETE = rota<{ id: string }>(async ({ req, user, params }) => {
  const escopo = req.nextUrl.searchParams.get("escopo") === "proximos" ? "proximos" : "este";
  await excluirLancamento(user.id, numeroId(params.id), escopo);
});
