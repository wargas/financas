import { corpo, rota } from "@/lib/api/rota";
import { alterarTagsEmLote } from "@financas/core/lancamentos/servico";

/** Adiciona/remove tags de vários lançamentos: corpo = `{ ids: number[], adicionar?: string[], remover?: string[] }`. */
export const POST = rota(async ({ req, user }) => {
  const { ids, adicionar, remover } = (await corpo(req)) as {
    ids: number[];
    adicionar?: string[];
    remover?: string[];
  };
  return alterarTagsEmLote(user.id, ids, { adicionar, remover });
});
