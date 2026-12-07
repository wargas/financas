import "server-only";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, lancamentoTag, tag } from "@/lib/db/schema";
import { intervaloDoMes, type AnoMes } from "@/lib/datas";
import type { LancamentoLinha, VisaoMes } from "./tipos";

export const colunasLancamento = {
  id: lancamento.id,
  data: lancamento.data,
  competencia: lancamento.competencia,
  descricao: lancamento.descricao,
  categoriaId: lancamento.categoriaId,
  categoriaNome: categoria.nome,
  tipo: categoria.tipo,
  valorCentavos: lancamento.valorCentavos,
  recorrente: lancamento.recorrente,
  serieId: lancamento.serieId,
  parcela: lancamento.parcela,
  totalParcelas: lancamento.totalParcelas,
  pago: lancamento.pago,
  semEfeito: lancamento.semEfeito,
  observacao: lancamento.observacao,
};

export function paraLinha({
  valorCentavos,
  competencia,
  ...l
}: { valorCentavos: number } & Omit<LancamentoLinha, "valor" | "tags">): LancamentoLinha {
  return { ...l, competencia: competencia.slice(0, 7), valor: valorCentavos / 100, tags: [] };
}

/** Preenche as tags das linhas (em ordem alfabética). */
export async function comTags(linhas: LancamentoLinha[]) {
  if (!linhas.length) return linhas;
  const rows = await db
    .select({ lancamentoId: lancamentoTag.lancamentoId, nome: tag.nome })
    .from(lancamentoTag)
    .innerJoin(tag, eq(tag.id, lancamentoTag.tagId))
    .where(inArray(lancamentoTag.lancamentoId, linhas.map((l) => l.id)))
    .orderBy(asc(tag.nome));
  const porLancamento = new Map<number, string[]>();
  for (const r of rows) porLancamento.set(r.lancamentoId, [...(porLancamento.get(r.lancamentoId) ?? []), r.nome]);
  return linhas.map((l) => ({ ...l, tags: porLancamento.get(l.id) ?? [] }));
}

/** Todas as tags do usuário, para sugerir ao digitar. */
export async function listarTags(userId: string) {
  const rows = await db.select({ nome: tag.nome }).from(tag).where(eq(tag.userId, userId)).orderBy(asc(tag.nome));
  return rows.map((r) => r.nome);
}

export async function listarLancamentosDoMes(userId: string, am: AnoMes, visao: VisaoMes = "competencia") {
  const { inicio, fim } = intervaloDoMes(am);
  const coluna = visao === "data" ? lancamento.data : lancamento.competencia;
  const rows = await db
    .select(colunasLancamento)
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), gte(coluna, inicio), lt(coluna, fim)))
    .orderBy(asc(lancamento.data), asc(lancamento.id));
  return comTags(rows.map(paraLinha));
}
