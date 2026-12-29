import { corpo, numeroId, rota } from "@/lib/api/rota";
import { alternarPago } from "@financas/core/lancamentos/servico";

/** Marca como pago/recebido: `{ pago: boolean }`. */
export const PUT = rota<{ id: string }>(async ({ req, user, params }) => {
  const { pago } = (await corpo(req)) as { pago: boolean };
  await alternarPago(user.id, numeroId(params.id), pago);
});
