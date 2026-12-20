import "server-only";
import { and, asc, eq, gte, lt, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { caixaMovimento } from "@/lib/db/schema";
import {
  chaveMes,
  intervaloDoMes,
  somarDiasISO,
  type AnoMes,
} from "@/lib/datas";
import { mesInteiro, type Periodo } from "./periodo";
import type { CaixaDoPeriodo, MovimentoCaixa, ResumoMesCaixa } from "./tipos";

/**
 * Saldo (em centavos) ao fim do dia anterior a `inicio` (YYYY-MM-DD): a soma de
 * todas as movimentações antes dessa data. O saldo inicial de um período é sempre
 * o saldo final da véspera.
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

/** Saldo (em reais) ao fim do dia `dia` (YYYY-MM-DD), com tudo até ele. */
export async function saldoNoDia(userId: string, dia: string) {
  return (await saldoFinalAntesDe(userId, somarDiasISO(dia, 1))) / 100;
}

/** Caixa do período: saldo inicial (o final da véspera de `de`) e movimentações. */
export async function caixaDoPeriodo(
  userId: string,
  periodo: Periodo,
): Promise<CaixaDoPeriodo> {
  const { de, ate } = periodo;
  const doUsuario = eq(caixaMovimento.userId, userId);

  const [saldoCentavos, movimentos] = await Promise.all([
    saldoFinalAntesDe(userId, de),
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
          gte(caixaMovimento.data, de),
          lte(caixaMovimento.data, ate),
        ),
      )
      .orderBy(asc(caixaMovimento.data), asc(caixaMovimento.id)),
  ]);

  return {
    de,
    ate,
    mes: mesInteiro(periodo),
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
