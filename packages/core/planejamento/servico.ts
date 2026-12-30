import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { categoria, metaMensal } from "../db/schema";
import { categoriaDoUsuario } from "../categorias/guard";
import { agendarAvisoMetas } from "../notificacoes/metas";

const anoSchema = z.number().int().min(2000).max(2100);
const valorSchema = z.number().finite().min(0).max(100_000_000);

/** Grava o valor planejado (em reais) de uma categoria em um ou mais meses. */
export async function salvarMetas(
  userId: string,
  categoriaId: number,
  ano: number,
  meses: number[],
  valorReais: number,
) {
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
  const cat = await categoriaDoUsuario(userId, categoriaId);
  anoSchema.parse(ano);
  z.array(z.number().int().min(1).max(12)).min(1).max(12).parse(meses);
  const valorCentavos = Math.round(valorSchema.parse(valorReais) * 100);

  await db
    .insert(metaMensal)
    .values(
      meses.map((mes) => ({ categoriaId: cat.id, ano, mes, valorCentavos })),
    )
    .onDuplicateKeyUpdate({ set: { valorCentavos } });
}

/**
 * Exclui as metas de uma categoria nos meses do ano (sem meses, o ano todo).
 * Devolve as que existiam, com o valor em reais.
 */
export async function excluirMetas(
  userId: string,
  categoriaId: number,
  ano: number,
  meses?: number[],
) {
  const cat = await categoriaDoUsuario(userId, categoriaId);
  anoSchema.parse(ano);
  if (meses)
    z.array(z.number().int().min(1).max(12)).min(1).max(12).parse(meses);
  const filtro = and(
    eq(metaMensal.categoriaId, cat.id),
    eq(metaMensal.ano, ano),
    meses && inArray(metaMensal.mes, meses),
  );
  const existentes = await db
    .select({ mes: metaMensal.mes, valorCentavos: metaMensal.valorCentavos })
    .from(metaMensal)
    .where(filtro)
    .orderBy(asc(metaMensal.mes));
  if (existentes.length) await db.delete(metaMensal).where(filtro);
  return existentes.map((m) => ({ mes: m.mes, valor: m.valorCentavos / 100 }));
}

/**
 * O que copiarAno faria: quantas metas da origem entram no destino (novas) e
 * quantas ficam de fora porque o destino já tem meta naquele mês.
 */
export async function previaCopiaAno(
  userId: string,
  origem: number,
  destino: number,
) {
  anoSchema.parse(origem);
  anoSchema.parse(destino);
  const metas = await db
    .select({
      categoriaId: metaMensal.categoriaId,
      mes: metaMensal.mes,
      ano: metaMensal.ano,
    })
    .from(metaMensal)
    .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
    .where(
      and(
        eq(categoria.userId, userId),
        inArray(metaMensal.ano, [origem, destino]),
      ),
    );
  const noDestino = new Set(
    metas
      .filter((m) => m.ano === destino)
      .map((m) => `${m.categoriaId}:${m.mes}`),
  );
  const daOrigem = metas.filter((m) => m.ano === origem);
  const novas = daOrigem.filter(
    (m) => !noDestino.has(`${m.categoriaId}:${m.mes}`),
  ).length;
  return { novas, mantidas: daOrigem.length - novas };
}

/** Copia as metas de um ano para outro, sem sobrescrever o que já existe no destino. */
export async function copiarAno(
  userId: string,
  origem: number,
  destino: number,
) {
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
    .where(and(eq(categoria.userId, userId), eq(metaMensal.ano, origem)));

  if (metas.length) {
    await db
      .insert(metaMensal)
      .values(metas.map((m) => ({ ...m, ano: destino })))
      .onDuplicateKeyUpdate({ set: { id: sql`id` } }); // mantém a meta existente
  }
}
