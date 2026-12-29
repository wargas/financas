import { rota } from "@/lib/api/rota";
import { criarCategoriasPadrao } from "@financas/core/categorias/servico";

/** Cria o conjunto inicial de categorias. */
export const POST = rota(async ({ user }) => {
  await criarCategoriasPadrao(user.id);
});
