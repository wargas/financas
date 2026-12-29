import "server-only";

import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { assinatura, lancamento } from "@/lib/db/schema";
import type { Assinatura, MesLancado } from "./tipos";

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
    cartao:
      a.cartaoId && a.cartaoNome
        ? { id: a.cartaoId, nome: a.cartaoNome }
        : null,
    nomeNaFatura: a.nomeNaFatura,
  }));
}

/** Meses (competência) já lançados de cada assinatura. */
export async function mesesLancados(userId: string): Promise<MesLancado[]> {
  const linhas = await db
    .selectDistinct({
      assinaturaId: lancamento.assinaturaId,
      competencia: lancamento.competencia,
    })
    .from(lancamento)
    .where(
      and(eq(lancamento.userId, userId), isNotNull(lancamento.assinaturaId)),
    );
  return linhas.map((l) => ({
    assinaturaId: l.assinaturaId!,
    competencia: l.competencia.slice(0, 7),
  }));
}
