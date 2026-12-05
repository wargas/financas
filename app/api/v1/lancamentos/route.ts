import { corpo, rota } from "@/lib/api/rota";
import { lerMes } from "@/lib/datas";
import { listarLancamentosDoMes } from "@/lib/lancamentos/queries";
import { salvarLancamento } from "@/lib/lancamentos/servico";
import type { LancamentoInput } from "@/lib/lancamentos/tipos";

/** Lançamentos do mês (`?mes=YYYY-MM&visao=competencia|data`). */
export const GET = rota(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  return listarLancamentosDoMes(user.id, lerMes(sp.get("mes")), sp.get("visao") === "data" ? "data" : "competencia");
});

/** Cria lançamento (único ou recorrente): corpo = LancamentoInput sem `id`. */
export const POST = rota(async ({ req, user }) => {
  const input = (await corpo(req)) as LancamentoInput;
  await salvarLancamento(user.id, { ...input, id: undefined });
});
