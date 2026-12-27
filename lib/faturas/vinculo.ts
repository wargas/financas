import "server-only";

import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { lancamentoFatura } from "@/lib/db/schema";
import { dividirValor } from "./ciclo";

// Faturas do cartão em que cada lançamento entra (lancamento_fatura): uma linha por
// parcela, com o valor do lançamento dividido igualmente entre elas.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Substitui as faturas dos lançamentos. `faturas` (YYYY-MM) vazio ou null = nenhuma.
 * O valor (centavos) é dividido entre elas, em ordem de mês.
 */
export async function gravarFaturas(
  tx: Tx | typeof db,
  itens: {
    lancamentoId: number;
    faturas: string[] | null;
    valorCentavos: number;
  }[],
) {
  if (!itens.length) return;
  await tx.delete(lancamentoFatura).where(
    inArray(
      lancamentoFatura.lancamentoId,
      itens.map((i) => i.lancamentoId),
    ),
  );
  const linhas = itens.flatMap(({ lancamentoId, faturas, valorCentavos }) => {
    const meses = [...new Set(faturas ?? [])].sort();
    const partes = dividirValor(valorCentavos, meses.length);
    return meses.map((mes, i) => ({
      lancamentoId,
      faturaMes: `${mes}-01`,
      valorCentavos: partes[i],
      parcela: i + 1,
      totalParcelas: meses.length,
    }));
  });
  for (let i = 0; i < linhas.length; i += 1000)
    await tx.insert(lancamentoFatura).values(linhas.slice(i, i + 1000));
}

/** Faturas (YYYY-MM, em ordem) de um lançamento. */
export async function faturasDoLancamento(
  tx: Tx | typeof db,
  lancamentoId: number,
) {
  const rows = await tx
    .select({ mes: lancamentoFatura.faturaMes })
    .from(lancamentoFatura)
    .where(eq(lancamentoFatura.lancamentoId, lancamentoId))
    .orderBy(asc(lancamentoFatura.faturaMes));
  return rows.map((r) => r.mes.slice(0, 7));
}
