import { rota } from "@/lib/api/rota";
import { hojeISO } from "@financas/core/datas";
import { relatorioMetas } from "@financas/core/relatorio/queries";

/** Metas × realizado por competência e categoria (`?ano=`). */
export const GET = rota(async ({ req, user }) => {
  const ano = Number(req.nextUrl.searchParams.get("ano")) || Number(hojeISO().slice(0, 4));
  return relatorioMetas(user.id, ano);
});
