import "server-only";

import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { emprestimo, emprestimoParcela } from "@/lib/db/schema";
import type { Emprestimo } from "./tipos";

export async function emprestimosDoUsuario(
  userId: string,
): Promise<Emprestimo[]> {
  const linhas = await db
    .select()
    .from(emprestimo)
    .where(eq(emprestimo.userId, userId))
    .orderBy(asc(emprestimo.primeiraParcela), asc(emprestimo.id));
  const marcadas = linhas.length
    ? await db
        .select({
          emprestimoId: emprestimoParcela.emprestimoId,
          numero: emprestimoParcela.numero,
          paga: emprestimoParcela.paga,
        })
        .from(emprestimoParcela)
        .where(
          inArray(
            emprestimoParcela.emprestimoId,
            linhas.map((e) => e.id),
          ),
        )
    : [];
  const porEmprestimo = Map.groupBy(marcadas, (m) => m.emprestimoId);
  return linhas.map((e) => ({
    id: e.id,
    descricao: e.descricao,
    valor: e.valorCentavos / 100,
    taxaPercentual: e.taxaMensalPpm / 10_000,
    parcela: e.parcelaCentavos / 100,
    prazo: e.prazoMeses,
    primeiraParcela: e.primeiraParcela,
    contratacao: e.dataContratacao,
    balao: e.balaoCentavos / 100,
    marcacoes: Object.fromEntries(
      (porEmprestimo.get(e.id) ?? []).map((m) => [m.numero, m.paga]),
    ),
  }));
}
