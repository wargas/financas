import "server-only";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, metaMensal } from "@/lib/db/schema";
import type { CategoriaResumo, OpcaoCategoria } from "./tipos";

export async function listarCategorias(userId: string): Promise<OpcaoCategoria[]> {
  return db
    .select({ id: categoria.id, nome: categoria.nome, tipo: categoria.tipo })
    .from(categoria)
    .where(eq(categoria.userId, userId))
    .orderBy(asc(categoria.tipo), asc(categoria.ordem), asc(categoria.nome));
}

/** Categorias com quantidade de lançamentos e meta anual planejada no ano informado. */
export async function resumoCategorias(userId: string, ano: number): Promise<CategoriaResumo[]> {
  const [cats, usos, metas] = await Promise.all([
    listarCategorias(userId),
    db
      .select({ categoriaId: lancamento.categoriaId, n: count() })
      .from(lancamento)
      .where(eq(lancamento.userId, userId))
      .groupBy(lancamento.categoriaId),
    db
      .select({
        categoriaId: metaMensal.categoriaId,
        total: sql<string>`sum(${metaMensal.valorCentavos})`,
      })
      .from(metaMensal)
      .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
      .where(and(eq(categoria.userId, userId), eq(metaMensal.ano, ano)))
      .groupBy(metaMensal.categoriaId),
  ]);
  const nUso = new Map(usos.map((u) => [u.categoriaId, u.n]));
  const meta = new Map(metas.map((m) => [m.categoriaId, Number(m.total) / 100]));
  return cats.map((c) => ({
    ...c,
    lancamentos: nUso.get(c.id) ?? 0,
    metaAnual: meta.get(c.id) ?? 0,
  }));
}
