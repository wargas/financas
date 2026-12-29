import { corpo, rota } from "@/lib/api/rota";
import { excluirEmLote } from "@financas/core/lancamentos/servico";

/** Exclui vários lançamentos: corpo = `{ ids: number[] }`. */
export const POST = rota(async ({ req, user }) => {
  const { ids } = (await corpo(req)) as { ids: number[] };
  return excluirEmLote(user.id, ids);
});
