import { corpo, rota } from "@/lib/api/rota";
import { lerMeses } from "@financas/core/datas";
import { listarLancamentosDosMeses } from "@financas/core/lancamentos/queries";
import { salvarLancamento } from "@financas/core/lancamentos/servico";
import type { LancamentoInput } from "@financas/core/lancamentos/tipos";

/** Lançamentos de um ou mais meses (`?mes=YYYY-MM` ou `?meses=YYYY-MM,YYYY-MM`; `&visao=competencia|data`). */
export const GET = rota(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  return listarLancamentosDosMeses(
    user.id,
    lerMeses(sp.get("meses"), sp.get("mes")),
    sp.get("visao") === "data" ? "data" : "competencia",
  );
});

/** Cria lançamento (único ou recorrente): corpo = LancamentoInput sem `id`. */
export const POST = rota(async ({ req, user }) => {
  const input = (await corpo(req)) as LancamentoInput;
  await salvarLancamento(user.id, { ...input, id: undefined });
});
