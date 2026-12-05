import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, metaMensal } from "@/lib/db/schema";
import type { LinhaPlano } from "./tipos";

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
