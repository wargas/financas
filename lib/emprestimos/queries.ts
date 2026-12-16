import "server-only";

import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { emprestimo } from "@/lib/db/schema";
import type { Emprestimo } from "./tipos";

export async function emprestimosDoUsuario(
  userId: string,
): Promise<Emprestimo[]> {
  const linhas = await db
    .select()
    .from(emprestimo)
    .where(eq(emprestimo.userId, userId))
    .orderBy(asc(emprestimo.primeiraParcela), asc(emprestimo.id));
  return linhas.map((e) => ({
    id: e.id,
    descricao: e.descricao,
    valor: e.valorCentavos / 100,
    taxaPercentual: e.taxaMensalPpm / 10_000,
    parcela: e.parcelaCentavos / 100,
    prazo: e.prazoMeses,
    primeiraParcela: e.primeiraParcela,
    contratacao: e.dataContratacao,
  }));
}
