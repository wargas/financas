import "server-only";

import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assinatura } from "@/lib/db/schema";
import type { Assinatura } from "./tipos";

export async function assinaturasDoUsuario(
  userId: string,
): Promise<Assinatura[]> {
  const linhas = await db
    .select()
    .from(assinatura)
    .where(eq(assinatura.userId, userId))
    .orderBy(asc(assinatura.diaVencimento), asc(assinatura.descricao));
  return linhas.map((a) => ({
    id: a.id,
    descricao: a.descricao,
    valor: a.valorCentavos / 100,
    diaVencimento: a.diaVencimento,
  }));
}
