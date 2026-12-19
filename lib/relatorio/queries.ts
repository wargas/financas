import "server-only";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, metaMensal } from "@/lib/db/schema";
import { hojeISO } from "@/lib/datas";
import type { CategoriaRelatorio, DadosRelatorio, LancamentoCartao } from "./tipos";

/** Metas e realizado (por competência) de cada categoria, mês a mês, no ano. */
export async function relatorioMetas(userId: string, ano: number): Promise<DadosRelatorio> {
  const mes = sql<number>`month(${lancamento.competencia})`;
  const [categorias, metas, realizado] = await Promise.all([
    db
      .select({ id: categoria.id, nome: categoria.nome, tipo: categoria.tipo })
      .from(categoria)
      .where(eq(categoria.userId, userId))
      .orderBy(asc(categoria.tipo), asc(categoria.ordem), asc(categoria.nome)),
    db
      .select({ categoriaId: metaMensal.categoriaId, mes: metaMensal.mes, valor: metaMensal.valorCentavos })
      .from(metaMensal)
      .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
      .where(and(eq(categoria.userId, userId), eq(metaMensal.ano, ano))),
    db
      .select({ categoriaId: lancamento.categoriaId, mes, total: sql<string>`sum(${lancamento.valorCentavos})` })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.userId, userId),
          eq(lancamento.semEfeito, false),
          gte(lancamento.competencia, `${ano}-01-01`),
          lt(lancamento.competencia, `${ano + 1}-01-01`),
        ),
      )
      .groupBy(lancamento.categoriaId, mes),
  ]);

  const porId = new Map<number, CategoriaRelatorio>(
    categorias.map((c) => [c.id, { ...c, metas: Array(12).fill(0), realizado: Array(12).fill(0) }]),
  );
  for (const m of metas) {
    const c = porId.get(m.categoriaId);
    if (c) c.metas[m.mes - 1] = m.valor / 100;
  }
  for (const r of realizado) {
    const c = porId.get(r.categoriaId);
    if (c) c.realizado[Number(r.mes) - 1] = Number(r.total) / 100;
  }

  const [anoHoje, mesHoje] = hojeISO().split("-").map(Number);
  const mesAtual = ano < anoHoje ? 13 : ano > anoHoje ? 0 : mesHoje;
  return { ano, mesAtual, categorias: [...porId.values()] };
}

/**
 * Despesas no cartão de crédito com competência no ano (e em dezembro do ano
 * anterior, para comparar janeiro). Sem efeito não entra.
 */
export async function lancamentosCartao(userId: string, ano: number): Promise<LancamentoCartao[]> {
  const linhas = await db
    .select({
      id: lancamento.id,
      data: lancamento.data,
      competencia: lancamento.competencia,
      descricao: lancamento.descricao,
      valor: lancamento.valorCentavos,
      categoria: categoria.nome,
      parcela: lancamento.parcela,
      totalParcelas: lancamento.totalParcelas,
      pago: lancamento.pago,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        eq(lancamento.userId, userId),
        eq(lancamento.formaPagamento, "cartao"),
        eq(lancamento.semEfeito, false),
        eq(categoria.tipo, "despesa"),
        gte(lancamento.competencia, `${ano - 1}-12-01`),
        lt(lancamento.competencia, `${ano + 1}-01-01`),
      ),
    )
    .orderBy(asc(lancamento.data), asc(lancamento.id));

  return linhas.map(({ competencia, valor, ...l }) => {
    const [a, m] = competencia.split("-").map(Number);
    return { ...l, mes: a < ano ? -1 : m - 1, valor: valor / 100 };
  });
}
