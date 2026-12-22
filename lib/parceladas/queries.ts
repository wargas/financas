import "server-only";

import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { compraParcelada } from "@/lib/db/schema";
import type { CompraParcelada } from "./tipos";

export async function comprasParceladasDoUsuario(
  userId: string,
): Promise<CompraParcelada[]> {
  const linhas = await db
    .select()
    .from(compraParcelada)
    .where(eq(compraParcelada.userId, userId))
    .orderBy(
      desc(compraParcelada.primeiraParcela),
      asc(compraParcelada.descricao),
    );
  return linhas.map((c) => ({
    id: c.id,
    descricao: c.descricao,
    valorParcela: c.valorParcelaCentavos / 100,
    quantidade: c.quantidade,
    primeiraParcela: c.primeiraParcela.slice(0, 7),
    cartao: { id: c.cartaoId, nome: c.cartaoNome },
  }));
}
