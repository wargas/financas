import "server-only";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { caixaMovimento, caixaSaldoInicial } from "@/lib/db/schema";
import { chaveMes, intervaloDoMes, type AnoMes } from "@/lib/datas";
import type { CaixaDoMes, MovimentoCaixa, ResumoMesCaixa } from "./tipos";

/**
 * Saldo (em centavos) ao fim do dia anterior a `inicio` (YYYY-MM-01): último saldo
 * inicial informado antes dessa data + movimentações desde ele (ou desde sempre).
 */
async function saldoFinalAntesDe(userId: string, inicio: string) {
  const [anterior] = await db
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
    .limit(1);
  const [{ soma }] = await db
    .select({ soma: somaComSinal })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        lt(caixaMovimento.data, inicio),
        anterior ? gte(caixaMovimento.data, anterior.mes) : undefined,
      ),
    );
  return (anterior?.valor ?? 0) + Number(soma);
}

const somaComSinal = sql<string>`coalesce(sum(case when ${caixaMovimento.tipo} = 'entrada' then ${caixaMovimento.valorCentavos} else -${caixaMovimento.valorCentavos} end), 0)`;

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

  const [[informado], finalAnteriorCentavos, movimentos] = await Promise.all([
    db
      .select({ valor: caixaSaldoInicial.valorCentavos })
      .from(caixaSaldoInicial)
      .where(
        and(
          eq(caixaSaldoInicial.userId, userId),
          eq(caixaSaldoInicial.mes, inicio),
        ),
      ),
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

/**
 * Resumo do caixa por mês no ano: entradas, saídas e saldo no fim do mês
 * (respeitando saldos iniciais informados). Meses futuros sem movimento ficam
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
  const [base, informados, somas] = await Promise.all([
    saldoFinalAntesDe(userId, inicio),
    db
      .select({
        mes: caixaSaldoInicial.mes,
        valor: caixaSaldoInicial.valorCentavos,
      })
      .from(caixaSaldoInicial)
      .where(
        and(
          eq(caixaSaldoInicial.userId, userId),
          gte(caixaSaldoInicial.mes, inicio),
          lt(caixaSaldoInicial.mes, fim),
        ),
      ),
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
  const informado = new Map(
    informados.map((i) => [Number(i.mes.slice(5, 7)), i.valor]),
  );
  const total = (m: number, tipo: "entrada" | "saida") =>
    Number(
      somas.find((s) => Number(s.mes) === m && s.tipo === tipo)?.total ?? 0,
    );

  let saldo = base;
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const [entradas, saidas] = [total(m, "entrada"), total(m, "saida")];
    saldo = (informado.get(m) ?? saldo) + entradas - saidas;
    const chave = chaveMes({ ano, mes: m });
    const futuroVazio =
      chave > mesAtual && !entradas && !saidas && !informado.has(m);
    return {
      mes: chave,
      entradas: entradas / 100,
      saidas: saidas / 100,
      saldo: futuroVazio ? null : saldo / 100,
    };
  });
}
