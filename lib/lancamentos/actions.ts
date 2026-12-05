"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { lancamento } from "@/lib/db/schema";
import { categoriaDoUsuario } from "@/lib/categorias/guard";
import {
  competenciaDe,
  deslocamentoCompetencia,
  somarMesesISO,
} from "@/lib/datas";
import { ErroDeUsuario, executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import type { LancamentoInput } from "./tipos";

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
  })
  .refine(
    (d) => Math.abs(deslocamentoCompetencia(d.data, d.competencia)) <= 12,
    {
      message: "A competência deve estar a no máximo 12 meses da data",
    },
  );

async function lancamentoDoUsuario(id: number) {
  const user = await requireUser();
  const [l] = await db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.id, id), eq(lancamento.userId, user.id)));
  if (!l) throw new ErroDeUsuario("Lançamento não encontrado");
  return l;
}

export async function salvarLancamento(input: LancamentoInput) {
  return executar(async () => {
    const d = schema.parse(input);
    const cat = await categoriaDoUsuario(d.categoriaId);
    const valorCentavos = Math.round(d.valor * 100);
    const observacao = d.observacao || null;
    // Distância (em meses) entre a data e a competência; repetida nas parcelas da série.
    const deslocamento = deslocamentoCompetencia(d.data, d.competencia);
    const competencia = `${d.competencia}-01`;

    if (d.id) {
      const atual = await lancamentoDoUsuario(d.id);
      // Campos desta parcela.
      await db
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
      if (d.aplicarNaSerie && atual.serieId && atual.parcela) {
        await db
          .update(lancamento)
          .set({
            descricao: d.descricao,
            categoriaId: cat.id,
            valorCentavos,
            observacao,
            competencia: sql`date_add(date_format(${lancamento.data}, '%Y-%m-01'), interval ${deslocamento} month)`,
          })
          .where(
            and(
              eq(lancamento.userId, cat.userId),
              eq(lancamento.serieId, atual.serieId),
              gte(lancamento.parcela, atual.parcela),
            ),
          );
      }
    } else if (d.recorrente) {
      const total = d.meses ?? 12;
      const serieId = randomUUID();
      await db.insert(lancamento).values(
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
    } else {
      await db.insert(lancamento).values({
        userId: cat.userId,
        categoriaId: cat.id,
        descricao: d.descricao,
        valorCentavos,
        data: d.data,
        competencia,
        pago: d.pago,
        observacao,
      });
    }
    refresh();
  });
}

export async function alternarPago(id: number, pago: boolean) {
  return executar(async () => {
    const l = await lancamentoDoUsuario(id);
    await db
      .update(lancamento)
      .set({ pago: z.boolean().parse(pago) })
      .where(eq(lancamento.id, l.id));
    refresh();
  });
}

/** Exclui um lançamento; com `proximos`, também as parcelas seguintes da mesma série. */
export async function excluirLancamento(
  id: number,
  escopo: "este" | "proximos" = "este",
) {
  return executar(async () => {
    const l = await lancamentoDoUsuario(id);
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
    refresh();
  });
}
