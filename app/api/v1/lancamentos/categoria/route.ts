import { corpo, rota } from "@/lib/api/rota";
import { alterarCategoriaEmLote } from "@/lib/lancamentos/servico";

/** Troca a categoria de vários lançamentos: corpo = `{ ids: number[], categoriaId: number }`. */
export const POST = rota(async ({ req, user }) => {
  const { ids, categoriaId } = (await corpo(req)) as { ids: number[]; categoriaId: number };
  return alterarCategoriaEmLote(user.id, ids, Number(categoriaId));
});
