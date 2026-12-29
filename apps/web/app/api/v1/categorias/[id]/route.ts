import { corpo, numeroId, rota } from "@/lib/api/rota";
import { excluirCategoria, salvarCategoria } from "@financas/core/categorias/servico";

/** Atualiza categoria: `{ nome, tipo }`. */
export const PUT = rota<{ id: string }>(async ({ req, user, params }) => {
  const { nome, tipo } = (await corpo(req)) as { nome: string; tipo: string };
  await salvarCategoria(user.id, { id: numeroId(params.id), nome, tipo });
});

export const DELETE = rota<{ id: string }>(async ({ user, params }) => {
  await excluirCategoria(user.id, numeroId(params.id));
});
