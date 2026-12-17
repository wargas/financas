import "server-only";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, metaMensal } from "@/lib/db/schema";
import { intervaloDoMes, type AnoMes } from "@/lib/datas";
import { colunasLancamento, comTags, paraLinha } from "@/lib/lancamentos/queries";

const reais = (v: string | number | null) => Number(v ?? 0) / 100;

// Comparações com o planejado usam a competência; pendências usam a data.

/** Receitas e despesas lançadas por mês (competência) no ano (para o gráfico). */
export async function fluxoDoAno(userId: string, ano: number) {
  const mes = sql<number>`month(${lancamento.competencia})`;
  const rows = await db
    .select({
      mes,
      tipo: categoria.tipo,
      total: sql<string>`sum(${lancamento.valorCentavos})`,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        eq(lancamento.userId, userId),
        eq(lancamento.semEfeito, false),
        gte(lancamento.competencia, `${ano}-01-01`),
        lt(lancamento.competencia, `${ano + 1}-01-01`),
      ),
    )
    .groupBy(mes, categoria.tipo);

  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, receitas: 0, despesas: 0 }));
  for (const r of rows) {
    const alvo = meses[Number(r.mes) - 1];
    if (r.tipo === "receita") alvo.receitas = reais(r.total);
    else alvo.despesas = reais(r.total);
  }
  return meses;
}

/** Totais do mês: lançado, já pago/recebido e planejado, por tipo. */
export async function totaisDoMes(userId: string, am: AnoMes) {
  const { inicio, fim } = intervaloDoMes(am);
  const [lancado, planejado] = await Promise.all([
    db
      .select({
        tipo: categoria.tipo,
        total: sql<string>`sum(${lancamento.valorCentavos})`,
        pago: sql<string>`sum(case when ${lancamento.pago} then ${lancamento.valorCentavos} else 0 end)`,
      })
      .from(lancamento)
      .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
      .where(
        and(
          eq(lancamento.userId, userId),
          eq(lancamento.semEfeito, false),
          gte(lancamento.competencia, inicio),
          lt(lancamento.competencia, fim),
        ),
      )
      .groupBy(categoria.tipo),
    db
      .select({ tipo: categoria.tipo, total: sql<string>`sum(${metaMensal.valorCentavos})` })
      .from(metaMensal)
      .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
      .where(and(eq(categoria.userId, userId), eq(metaMensal.ano, am.ano), eq(metaMensal.mes, am.mes)))
      .groupBy(categoria.tipo),
  ]);

  const vazio = { lancado: 0, pago: 0, planejado: 0 };
  const out = { receita: { ...vazio }, despesa: { ...vazio } };
  for (const r of lancado) {
    out[r.tipo].lancado = reais(r.total);
    out[r.tipo].pago = reais(r.pago);
  }
  for (const p of planejado) out[p.tipo].planejado = reais(p.total);
  return out;
}

/**
 * Categorias do mês (receitas e despesas): meta x lançado, por competência e sem
 * os "sem efeito". Só as que têm lançamento ou meta; maiores primeiro.
 */
export async function metasPorCategoria(userId: string, am: AnoMes) {
  const { inicio, fim } = intervaloDoMes(am);
  const [cats, lancado, metas] = await Promise.all([
    db
      .select({ id: categoria.id, nome: categoria.nome, tipo: categoria.tipo })
      .from(categoria)
      .where(eq(categoria.userId, userId)),
    db
      .select({ categoriaId: lancamento.categoriaId, total: sql<string>`sum(${lancamento.valorCentavos})` })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.userId, userId),
          eq(lancamento.semEfeito, false),
          gte(lancamento.competencia, inicio),
          lt(lancamento.competencia, fim),
        ),
      )
      .groupBy(lancamento.categoriaId),
    db
      .select({ categoriaId: metaMensal.categoriaId, valor: metaMensal.valorCentavos })
      .from(metaMensal)
      .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
      .where(and(eq(categoria.userId, userId), eq(metaMensal.ano, am.ano), eq(metaMensal.mes, am.mes))),
  ]);
  const gasto = new Map(lancado.map((l) => [l.categoriaId, reais(l.total)]));
  const meta = new Map(metas.map((m) => [m.categoriaId, reais(m.valor)]));
  return cats
    .map((c) => ({ ...c, lancado: gasto.get(c.id) ?? 0, meta: meta.get(c.id) ?? 0 }))
    .filter((c) => c.lancado > 0 || c.meta > 0)
    .sort((a, b) => b.lancado - a.lancado || b.meta - a.meta);
}

export type MetaCategoria = Awaited<ReturnType<typeof metasPorCategoria>>[number];

/** Despesas do mês por categoria: meta x lançado (usado pela API). */
export async function despesasPorCategoria(userId: string, am: AnoMes) {
  return (await metasPorCategoria(userId, am))
    .filter((c) => c.tipo === "despesa")
    .map(({ id, nome, lancado, meta }) => ({ id, nome, lancado, meta }));
}

/** Lançamentos ainda não pagos/recebidos até o fim do mês (inclui atrasados). */
export async function pendentesAte(userId: string, am: AnoMes, limite = 8) {
  const { fim } = intervaloDoMes(am);
  const rows = await db
    .select(colunasLancamento)
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), eq(lancamento.pago, false), eq(lancamento.semEfeito, false), lt(lancamento.data, fim)))
    .orderBy(asc(lancamento.data))
    .limit(limite);
  return comTags(rows.map(paraLinha));
}
