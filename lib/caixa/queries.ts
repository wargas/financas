import "server-only";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { caixaMovimento } from "@/lib/db/schema";
import { chaveMes, intervaloDoMes, type AnoMes } from "@/lib/datas";
import type { CaixaDoMes, MovimentoCaixa, ResumoMesCaixa } from "./tipos";

/**
 * Saldo (em centavos) ao fim do dia anterior a `inicio` (YYYY-MM-01): a soma de
 * todas as movimentações antes dessa data. O saldo inicial de um mês é sempre o
 * saldo final do mês anterior.
 */
async function saldoFinalAntesDe(userId: string, inicio: string) {
  const [{ soma }] = await db
    .select({ soma: somaComSinal })
    .from(caixaMovimento)
    .where(
      and(eq(caixaMovimento.userId, userId), lt(caixaMovimento.data, inicio)),
    );
  return Number(soma);
}

const somaComSinal = sql<string>`coalesce(sum(case when ${caixaMovimento.tipo} = 'entrada' then ${caixaMovimento.valorCentavos} else -${caixaMovimento.valorCentavos} end), 0)`;

/** Caixa do mês: saldo inicial (o final do mês anterior) e movimentações. */
export async function caixaDoMes(
  userId: string,
  am: AnoMes,
): Promise<CaixaDoMes> {
  const { inicio, fim } = intervaloDoMes(am);
  const doUsuario = eq(caixaMovimento.userId, userId);

  const [saldoCentavos, movimentos] = await Promise.all([
    saldoFinalAntesDe(userId, inicio),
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

  return {
    mes: chaveMes(am),
    saldoInicial: saldoCentavos / 100,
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

/**
 * Resumo do caixa por mês no ano: entradas, saídas e saldo no fim do mês
 * (acumulado desde a primeira movimentação). Meses futuros sem movimento ficam
 * sem saldo, para a linha parar no mês atual.
 */
export async function fluxoCaixaDoAno(
  userId: string,
  ano: number,
  mesAtual: string,
): Promise<ResumoMesCaixa[]> {
  const inicio = `${ano}-01-01`;
  const fim = `${ano + 1}-01-01`;
  const mes = sql<number>`month(${caixaMovimento.data})`;
  const [base, somas] = await Promise.all([
    saldoFinalAntesDe(userId, inicio),
    db
      .select({
        mes,
        tipo: caixaMovimento.tipo,
        total: sql<string>`sum(${caixaMovimento.valorCentavos})`,
      })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          gte(caixaMovimento.data, inicio),
          lt(caixaMovimento.data, fim),
        ),
      )
      .groupBy(mes, caixaMovimento.tipo),
  ]);
  const total = (m: number, tipo: "entrada" | "saida") =>
    Number(
      somas.find((s) => Number(s.mes) === m && s.tipo === tipo)?.total ?? 0,
    );

  let saldo = base;
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const [entradas, saidas] = [total(m, "entrada"), total(m, "saida")];
    saldo += entradas - saidas;
    const chave = chaveMes({ ano, mes: m });
    const futuroVazio = chave > mesAtual && !entradas && !saidas;
    return {
      mes: chave,
      entradas: entradas / 100,
      saidas: saidas / 100,
      saldo: futuroVazio ? null : saldo / 100,
    };
  });
}
