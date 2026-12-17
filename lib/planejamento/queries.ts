import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, metaMensal } from "@/lib/db/schema";
import { chaveMes, type AnoMes } from "@/lib/datas";
import type { LinhaPlano, MetaDoPeriodo } from "./tipos";

export async function carregarPlano(userId: string, ano: number): Promise<LinhaPlano[]> {
  const [categorias, metas] = await Promise.all([
    db
      .select()
      .from(categoria)
      .where(eq(categoria.userId, userId))
      .orderBy(asc(categoria.tipo), asc(categoria.ordem), asc(categoria.nome)),
    db
      .select({
        categoriaId: metaMensal.categoriaId,
        mes: metaMensal.mes,
        valorCentavos: metaMensal.valorCentavos,
      })
      .from(metaMensal)
      .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
      .where(and(eq(categoria.userId, userId), eq(metaMensal.ano, ano))),
  ]);

  const linhas = new Map<number, LinhaPlano>(
    categorias.map((c) => [
      c.id,
      { id: c.id, nome: c.nome, tipo: c.tipo, meses: Array(12).fill(0) },
    ]),
  );
  for (const m of metas) {
    const linha = linhas.get(m.categoriaId);
    if (linha) linha.meses[m.mes - 1] = m.valorCentavos / 100;
  }
  return [...linhas.values()];
}

/**
 * Por categoria, a soma das metas dos meses e o realizado nesses meses (por
 * competência, sem os "sem efeito"), como no relatório de metas.
 */
export async function metasDosMeses(
  userId: string,
  meses: AnoMes[],
): Promise<Record<number, MetaDoPeriodo>> {
  if (!meses.length) return {};
  const competencias = [...new Set(meses.map((m) => `${chaveMes(m)}-01`))];
  const [metas, realizado] = await Promise.all([
    db
      .select({
        categoriaId: metaMensal.categoriaId,
        total: sql<string>`sum(${metaMensal.valorCentavos})`,
      })
      .from(metaMensal)
      .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
      .where(
        and(
          eq(categoria.userId, userId),
          or(
            ...meses.map((m) =>
              and(eq(metaMensal.ano, m.ano), eq(metaMensal.mes, m.mes)),
            ),
          ),
        ),
      )
      .groupBy(metaMensal.categoriaId),
    db
      .select({
        categoriaId: lancamento.categoriaId,
        total: sql<string>`sum(${lancamento.valorCentavos})`,
      })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.userId, userId),
          eq(lancamento.semEfeito, false),
          inArray(lancamento.competencia, competencias),
        ),
      )
      .groupBy(lancamento.categoriaId),
  ]);
  const r: Record<number, MetaDoPeriodo> = {};
  for (const m of metas)
    r[m.categoriaId] = { meta: Number(m.total) / 100, realizado: 0 };
  for (const x of realizado)
    (r[x.categoriaId] ??= { meta: 0, realizado: 0 }).realizado =
      Number(x.total) / 100;
  return r;
}
