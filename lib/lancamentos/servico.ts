import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { lancamento, lancamentoTag, tag } from "@/lib/db/schema";
import { categoriaDoUsuario } from "@/lib/categorias/guard";
import {
  competenciaDe,
  deslocamentoCompetencia,
  somarMesesISO,
} from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import {
  normalizarTags,
  TAGS_POR_LANCAMENTO,
  type LancamentoInput,
} from "./tipos";

const schema = z
  .object({
    id: z.number().int().positive().optional(),
    descricao: z.string().trim().min(1, "Informe a descrição").max(200),
    categoriaId: z.number().int().positive("Escolha a categoria"),
    valor: z
      .number()
      .finite()
      .positive("O valor deve ser maior que zero")
      .max(100_000_000),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
    competencia: z.string().regex(/^\d{4}-\d{2}$/, "Competência inválida"),
    recorrente: z.boolean(),
    meses: z.number().int().min(2).max(120).optional(),
    pago: z.boolean(),
    observacao: z.string().trim().max(2000).optional(),
    aplicarNaSerie: z.boolean().optional(),
    tags: z
      .array(z.string())
      .max(50)
      .transform(normalizarTags)
      .refine(
        (t) => t.length <= TAGS_POR_LANCAMENTO,
        `Use no máximo ${TAGS_POR_LANCAMENTO} tags`,
      )
      .optional(),
  })
  .refine(
    (d) => Math.abs(deslocamentoCompetencia(d.data, d.competencia)) <= 12,
    {
      message: "A competência deve estar a no máximo 12 meses da data",
    },
  );

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Substitui as tags dos lançamentos (criando as que ainda não existem). */
async function definirTags(
  tx: Tx,
  userId: string,
  lancamentoIds: number[],
  nomes: string[],
) {
  if (!lancamentoIds.length) return;
  await tx
    .delete(lancamentoTag)
    .where(inArray(lancamentoTag.lancamentoId, lancamentoIds));
  if (nomes.length) {
    // Grafia já existente prevalece: o índice único ignora maiúsculas e acentos.
    await tx
      .insert(tag)
      .values(nomes.map((nome) => ({ userId, nome })))
      .onDuplicateKeyUpdate({ set: { id: sql`id` } });
    const tags = await tx
      .select({ id: tag.id })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.nome, nomes)));
    await tx
      .insert(lancamentoTag)
      .values(
        lancamentoIds.flatMap((lancamentoId) =>
          tags.map((t) => ({ lancamentoId, tagId: t.id })),
        ),
      )
      .onDuplicateKeyUpdate({ set: { id: sql`${lancamentoTag.id}` } });
  }
  await limparTagsSemUso(tx, userId);
}

/** Remove tags que não estão em nenhum lançamento (somem das sugestões e do filtro). */
async function limparTagsSemUso(tx: Tx | typeof db, userId: string) {
  await tx
    .delete(tag)
    .where(
      and(
        eq(tag.userId, userId),
        sql`not exists (select 1 from ${lancamentoTag} where ${lancamentoTag.tagId} = ${tag.id})`,
      ),
    );
}

async function lancamentoDoUsuario(userId: string, id: number) {
  const [l] = await db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.id, id), eq(lancamento.userId, userId)));
  if (!l) throw new ErroDeUsuario("Lançamento não encontrado");
  return l;
}

export async function salvarLancamento(userId: string, input: LancamentoInput) {
  const d = schema.parse(input);
  const cat = await categoriaDoUsuario(userId, d.categoriaId);
  const valorCentavos = Math.round(d.valor * 100);
  const observacao = d.observacao || null;
  // Distância (em meses) entre a data e a competência; repetida nas parcelas da série.
  const deslocamento = deslocamentoCompetencia(d.data, d.competencia);
  const competencia = `${d.competencia}-01`;

  const atual = d.id ? await lancamentoDoUsuario(userId, d.id) : null;
  await db.transaction(async (tx) => {
    if (atual) {
      // Campos desta parcela.
      await tx
        .update(lancamento)
        .set({
          descricao: d.descricao,
          categoriaId: cat.id,
          valorCentavos,
          data: d.data,
          competencia,
          pago: d.pago,
          observacao,
        })
        .where(eq(lancamento.id, atual.id));
      // Campos compartilhados nas próximas parcelas da série (datas e status ficam como estão;
      // a competência guarda a mesma distância da data de cada parcela).
      let ids = [atual.id];
      if (d.aplicarNaSerie && atual.serieId && atual.parcela) {
        const daSerie = and(
          eq(lancamento.userId, cat.userId),
          eq(lancamento.serieId, atual.serieId),
          gte(lancamento.parcela, atual.parcela),
        );
        await tx
          .update(lancamento)
          .set({
            descricao: d.descricao,
            categoriaId: cat.id,
            valorCentavos,
            observacao,
            competencia: sql`date_add(date_format(${lancamento.data}, '%Y-%m-01'), interval ${deslocamento} month)`,
          })
          .where(daSerie);
        ids = (
          await tx.select({ id: lancamento.id }).from(lancamento).where(daSerie)
        ).map((l) => l.id);
      }
      if (d.tags) await definirTags(tx, userId, ids, d.tags);
    } else if (d.recorrente) {
      const total = d.meses ?? 12;
      const serieId = randomUUID();
      await tx.insert(lancamento).values(
        Array.from({ length: total }, (_, i) => ({
          userId: cat.userId,
          categoriaId: cat.id,
          descricao: d.descricao,
          valorCentavos,
          data: somarMesesISO(d.data, i),
          competencia: `${competenciaDe(d.data, i + deslocamento)}-01`,
          recorrente: true,
          serieId,
          parcela: i + 1,
          totalParcelas: total,
          pago: i === 0 ? d.pago : false, // "já pago" vale só para a primeira parcela
          observacao,
        })),
      );
      const ids = await tx
        .select({ id: lancamento.id })
        .from(lancamento)
        .where(
          and(
            eq(lancamento.userId, cat.userId),
            eq(lancamento.serieId, serieId),
          ),
        );
      await definirTags(
        tx,
        userId,
        ids.map((l) => l.id),
        d.tags ?? [],
      );
    } else {
      const [{ id }] = await tx
        .insert(lancamento)
        .values({
          userId: cat.userId,
          categoriaId: cat.id,
          descricao: d.descricao,
          valorCentavos,
          data: d.data,
          competencia,
          pago: d.pago,
          observacao,
        })
        .$returningId();
      await definirTags(tx, userId, [id], d.tags ?? []);
    }
  });
}

export async function alternarPago(userId: string, id: number, pago: boolean) {
  const l = await lancamentoDoUsuario(userId, id);
  await db
    .update(lancamento)
    .set({ pago: z.boolean().parse(pago) })
    .where(eq(lancamento.id, l.id));
}

/** Exclui um lançamento; com `proximos`, também as parcelas seguintes da mesma série. */
export async function excluirLancamento(
  userId: string,
  id: number,
  escopo: "este" | "proximos" = "este",
) {
  const l = await lancamentoDoUsuario(userId, id);
  if (escopo === "proximos" && l.serieId && l.parcela) {
    await db
      .delete(lancamento)
      .where(
        and(
          eq(lancamento.userId, l.userId),
          eq(lancamento.serieId, l.serieId),
          gte(lancamento.parcela, l.parcela),
        ),
      );
  } else {
    await db.delete(lancamento).where(eq(lancamento.id, l.id));
  }
  await limparTagsSemUso(db, userId); // as ligações caem em cascata
}
