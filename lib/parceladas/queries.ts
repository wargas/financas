import "server-only";

import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { compraParcelaAjuste, compraParcelada } from "@/lib/db/schema";
import type { CompraParcelada } from "./tipos";

export async function comprasParceladasDoUsuario(
  userId: string,
): Promise<CompraParcelada[]> {
  const [linhas, ajustes] = await Promise.all([
    db
      .select()
      .from(compraParcelada)
      .where(eq(compraParcelada.userId, userId))
      .orderBy(
        desc(compraParcelada.primeiraParcela),
        asc(compraParcelada.descricao),
      ),
    db
      .select({
        compraId: compraParcelaAjuste.compraId,
        parcela: compraParcelaAjuste.parcela,
        deslocamento: compraParcelaAjuste.deslocamento,
      })
      .from(compraParcelaAjuste)
      .innerJoin(
        compraParcelada,
        eq(compraParcelada.id, compraParcelaAjuste.compraId),
      )
      .where(eq(compraParcelada.userId, userId)),
  ]);
  const porCompra = new Map<number, Record<number, number>>();
  for (const a of ajustes) {
    const m = porCompra.get(a.compraId) ?? {};
    m[a.parcela] = a.deslocamento;
    porCompra.set(a.compraId, m);
  }
  return linhas.map((c) => ({
    id: c.id,
    descricao: c.descricao,
    valorParcela: c.valorParcelaCentavos / 100,
    quantidade: c.quantidade,
    primeiraParcela: c.primeiraParcela.slice(0, 7),
    cartao: { id: c.cartaoId, nome: c.cartaoNome },
    ajustes: porCompra.get(c.id) ?? {},
  }));
}
