import { rota } from "@/lib/api/rota";
import { despesasPorCategoria, fluxoDoAno, pendentesAte, totaisDoMes } from "@financas/core/dashboard/queries";
import { lerMes } from "@financas/core/datas";

/** Painel do mês (`?mes=YYYY-MM`): totais, fluxo do ano, despesas × metas e pendentes. */
export const GET = rota(async ({ req, user }) => {
  const am = lerMes(req.nextUrl.searchParams.get("mes"));
  const [totais, fluxo, despesas, pendentes] = await Promise.all([
    totaisDoMes(user.id, am),
    fluxoDoAno(user.id, am.ano),
    despesasPorCategoria(user.id, am),
    pendentesAte(user.id, am),
  ]);
  return { ano: am.ano, mes: am.mes, totais, fluxo, despesas, pendentes };
});
