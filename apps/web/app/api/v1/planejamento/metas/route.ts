import { corpo, rota } from "@/lib/api/rota";
import { salvarMetas } from "@financas/core/planejamento/servico";

/** Grava a meta: `{ categoriaId, ano, meses: number[], valor }` (valor em reais). */
export const PUT = rota(async ({ req, user }) => {
  const b = (await corpo(req)) as { categoriaId: number; ano: number; meses: number[]; valor: number };
  await salvarMetas(user.id, b.categoriaId, b.ano, b.meses, b.valor);
});
