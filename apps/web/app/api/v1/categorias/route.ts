import { corpo, rota } from "@/lib/api/rota";
import { resumoCategorias } from "@financas/core/categorias/queries";
import { salvarCategoria } from "@financas/core/categorias/servico";
import { hojeISO } from "@financas/core/datas";

/** Categorias com nº de lançamentos e meta anual (`?ano=`, padrão: ano atual). */
export const GET = rota(async ({ req, user }) => {
  const ano = Number(req.nextUrl.searchParams.get("ano")) || Number(hojeISO().slice(0, 4));
  return resumoCategorias(user.id, ano);
});

/** Cria categoria: `{ nome, tipo }`. */
export const POST = rota(async ({ req, user }) => {
  const { nome, tipo } = (await corpo(req)) as { nome: string; tipo: string };
  await salvarCategoria(user.id, { nome, tipo });
});
