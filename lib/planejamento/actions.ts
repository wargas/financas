"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { categoria, metaMensal } from "@/lib/db/schema";
import { categoriaDoUsuario } from "@/lib/categorias/guard";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";

const anoSchema = z.number().int().min(2000).max(2100);
const valorSchema = z.number().finite().min(0).max(100_000_000);

/** Grava o valor planejado (em reais) de uma categoria em um ou mais meses. */
export async function salvarMetas(
  categoriaId: number,
  ano: number,
  meses: number[],
  valorReais: number,
) {
  return executar(async () => {
    const cat = await categoriaDoUsuario(categoriaId);
    anoSchema.parse(ano);
    z.array(z.number().int().min(1).max(12)).min(1).max(12).parse(meses);
    const valorCentavos = Math.round(valorSchema.parse(valorReais) * 100);

    await db
      .insert(metaMensal)
      .values(meses.map((mes) => ({ categoriaId: cat.id, ano, mes, valorCentavos })))
      .onDuplicateKeyUpdate({ set: { valorCentavos } });
  });
}

/** Copia as metas de um ano para outro, sem sobrescrever o que já existe no destino. */
export async function copiarAno(origem: number, destino: number) {
  const user = await requireUser();
  anoSchema.parse(origem);
  anoSchema.parse(destino);

  const metas = await db
    .select({
      categoriaId: metaMensal.categoriaId,
      mes: metaMensal.mes,
      valorCentavos: metaMensal.valorCentavos,
    })
    .from(metaMensal)
    .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
    .where(and(eq(categoria.userId, user.id), eq(metaMensal.ano, origem)));

  if (metas.length) {
    await db
      .insert(metaMensal)
      .values(metas.map((m) => ({ ...m, ano: destino })))
      .onDuplicateKeyUpdate({ set: { id: sql`id` } }); // mantém a meta existente
  }
  refresh();
}
