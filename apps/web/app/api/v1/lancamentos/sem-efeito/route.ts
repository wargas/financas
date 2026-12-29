import { corpo, rota } from "@/lib/api/rota";
import { definirSemEfeitoEmLote } from "@financas/core/lancamentos/servico";

/** Marca/desmarca vários lançamentos como sem efeito: corpo = `{ ids: number[], semEfeito: boolean }`. */
export const POST = rota(async ({ req, user }) => {
  const { ids, semEfeito } = (await corpo(req)) as { ids: number[]; semEfeito: boolean };
  return definirSemEfeitoEmLote(user.id, ids, semEfeito);
});
