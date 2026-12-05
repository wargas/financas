import "server-only";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento } from "@/lib/db/schema";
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
  observacao: lancamento.observacao,
};

export function paraLinha({
  valorCentavos,
  competencia,
  ...l
}: { valorCentavos: number } & Omit<LancamentoLinha, "valor">): LancamentoLinha {
  return { ...l, competencia: competencia.slice(0, 7), valor: valorCentavos / 100 };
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
  return rows.map(paraLinha);
}
