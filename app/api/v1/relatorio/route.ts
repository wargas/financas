import { rota } from "@/lib/api/rota";
import { hojeISO } from "@/lib/datas";
import { relatorioMetas } from "@/lib/relatorio/queries";

/** Metas × realizado por competência e categoria (`?ano=`). */
export const GET = rota(async ({ req, user }) => {
  const ano = Number(req.nextUrl.searchParams.get("ano")) || Number(hojeISO().slice(0, 4));
  return relatorioMetas(user.id, ano);
});
