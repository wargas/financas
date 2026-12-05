import { rota } from "@/lib/api/rota";
import { hojeISO } from "@/lib/datas";
import { carregarPlano } from "@/lib/planejamento/queries";

/** Metas do ano (`?ano=`): uma linha por categoria com 12 valores em reais. */
export const GET = rota(async ({ req, user }) => {
  const ano = Number(req.nextUrl.searchParams.get("ano")) || Number(hojeISO().slice(0, 4));
  return { ano, linhas: await carregarPlano(user.id, ano) };
});
