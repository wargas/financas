import "server-only";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { caixaMovimento, caixaSaldoInicial } from "@/lib/db/schema";
import { chaveMes, intervaloDoMes, type AnoMes } from "@/lib/datas";
import type { CaixaDoMes, MovimentoCaixa } from "./tipos";

/**
 * Caixa do mês. Sem saldo inicial informado, ele vem do último mês informado
 * antes deste, somando as movimentações até o fim do mês anterior (ou de zero,
 * se nunca houve saldo informado).
 */
export async function caixaDoMes(
  userId: string,
  am: AnoMes,
): Promise<CaixaDoMes> {
  const { inicio, fim } = intervaloDoMes(am);
  const doUsuario = eq(caixaMovimento.userId, userId);

  const [[informado], [anterior], movimentos] = await Promise.all([
    db
      .select({ valor: caixaSaldoInicial.valorCentavos })
      .from(caixaSaldoInicial)
      .where(
        and(
          eq(caixaSaldoInicial.userId, userId),
          eq(caixaSaldoInicial.mes, inicio),
        ),
      ),
    db
      .select({
        mes: caixaSaldoInicial.mes,
        valor: caixaSaldoInicial.valorCentavos,
      })
      .from(caixaSaldoInicial)
      .where(
        and(
          eq(caixaSaldoInicial.userId, userId),
          lt(caixaSaldoInicial.mes, inicio),
        ),
      )
      .orderBy(desc(caixaSaldoInicial.mes))
      .limit(1),
    db
      .select({
        id: caixaMovimento.id,
        data: caixaMovimento.data,
        descricao: caixaMovimento.descricao,
        tipo: caixaMovimento.tipo,
        valorCentavos: caixaMovimento.valorCentavos,
      })
      .from(caixaMovimento)
      .where(
        and(
          doUsuario,
          gte(caixaMovimento.data, inicio),
          lt(caixaMovimento.data, fim),
        ),
      )
      .orderBy(asc(caixaMovimento.data), asc(caixaMovimento.id)),
  ]);

  // Saldo final do mês anterior: último saldo informado antes deste mês + movimentações até aqui.
  const [{ soma }] = await db
    .select({
      soma: sql<string>`coalesce(sum(case when ${caixaMovimento.tipo} = 'entrada' then ${caixaMovimento.valorCentavos} else -${caixaMovimento.valorCentavos} end), 0)`,
    })
    .from(caixaMovimento)
    .where(
      and(
        doUsuario,
        lt(caixaMovimento.data, inicio),
        anterior ? gte(caixaMovimento.data, anterior.mes) : undefined,
      ),
    );
  const finalAnteriorCentavos = (anterior?.valor ?? 0) + Number(soma);
  const saldoCentavos = informado?.valor ?? finalAnteriorCentavos;

  return {
    mes: chaveMes(am),
    saldoInicial: saldoCentavos / 100,
    saldoInformado: informado !== undefined,
    saldoFinalAnterior: finalAnteriorCentavos / 100,
    movimentos: movimentos.map(({ valorCentavos, ...m }) => ({
      ...m,
      valor: valorCentavos / 100,
    })),
  };
}

/** Movimentações de um mês (sem saldo), em ordem de data. */
export async function movimentosDoMes(
  userId: string,
  am: AnoMes,
): Promise<MovimentoCaixa[]> {
  const { inicio, fim } = intervaloDoMes(am);
  const rows = await db
    .select({
      id: caixaMovimento.id,
      data: caixaMovimento.data,
      descricao: caixaMovimento.descricao,
      tipo: caixaMovimento.tipo,
      valorCentavos: caixaMovimento.valorCentavos,
    })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        gte(caixaMovimento.data, inicio),
        lt(caixaMovimento.data, fim),
      ),
    )
    .orderBy(asc(caixaMovimento.data), asc(caixaMovimento.id));
  return rows.map(({ valorCentavos, ...m }) => ({
    ...m,
    valor: valorCentavos / 100,
  }));
}
