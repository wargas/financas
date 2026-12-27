import "server-only";
import { and, asc, eq, gte, inArray, lt, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, lancamentoFatura, lancamentoTag, tag } from "@/lib/db/schema";
import { intervalosDosMeses, type AnoMes } from "@/lib/datas";
import { listarOrigens } from "@/lib/despezzas";
import { ciclosDosCartoes, type CicloDoCartao } from "@/lib/faturas/despezzas";
import type { LancamentoLinha, OrigemLancamento, VisaoMes } from "./tipos";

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
  formaPagamento: lancamento.formaPagamento,
  origemId: lancamento.origemId,
  externoId: lancamento.externoId,
  conciliado: lancamento.conciliado,
  observacao: lancamento.observacao,
};

export function paraLinha({
  valorCentavos,
  competencia,
  externoId,
  ...l
}: { valorCentavos: number; externoId: string | null } & Omit<
  LancamentoLinha,
  "valor" | "tags" | "importado" | "faturas"
>): LancamentoLinha {
  return {
    ...l,
    competencia: competencia.slice(0, 7),
    faturas: [],
    valor: valorCentavos / 100,
    importado: externoId !== null,
    tags: [],
  };
}

/** Preenche as tags (em ordem alfabética) e as faturas do cartão (em ordem) das linhas. */
export async function comTags(linhas: LancamentoLinha[]) {
  if (!linhas.length) return linhas;
  const ids = linhas.map((l) => l.id);
  const [rows, faturas] = await Promise.all([
    db
      .select({ lancamentoId: lancamentoTag.lancamentoId, nome: tag.nome })
      .from(lancamentoTag)
      .innerJoin(tag, eq(tag.id, lancamentoTag.tagId))
      .where(inArray(lancamentoTag.lancamentoId, ids))
      .orderBy(asc(tag.nome)),
    db
      .select({ lancamentoId: lancamentoFatura.lancamentoId, mes: lancamentoFatura.faturaMes })
      .from(lancamentoFatura)
      .where(inArray(lancamentoFatura.lancamentoId, ids))
      .orderBy(asc(lancamentoFatura.faturaMes)),
  ]);
  const porLancamento = new Map<number, string[]>();
  for (const r of rows) porLancamento.set(r.lancamentoId, [...(porLancamento.get(r.lancamentoId) ?? []), r.nome]);
  const faturasPor = new Map<number, string[]>();
  for (const f of faturas)
    faturasPor.set(f.lancamentoId, [...(faturasPor.get(f.lancamentoId) ?? []), f.mes.slice(0, 7)]);
  return linhas.map((l) => ({ ...l, tags: porLancamento.get(l.id) ?? [], faturas: faturasPor.get(l.id) ?? [] }));
}

/** Todas as tags do usuário, para sugerir ao digitar. */
export async function listarTags(userId: string) {
  const rows = await db.select({ nome: tag.nome }).from(tag).where(eq(tag.userId, userId)).orderBy(asc(tag.nome));
  return rows.map((r) => r.nome);
}

/** Lançamentos de um ou mais meses (por competência ou pela data). */
export async function listarLancamentosDosMeses(
  userId: string,
  meses: AnoMes[],
  visao: VisaoMes = "competencia",
) {
  const coluna = visao === "data" ? lancamento.data : lancamento.competencia;
  const periodos = intervalosDosMeses(meses).map(({ inicio, fim }) => and(gte(coluna, inicio), lt(coluna, fim)));
  const rows = await db
    .select(colunasLancamento)
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), or(...periodos)))
    .orderBy(asc(lancamento.data), asc(lancamento.id));
  return comTags(rows.map(paraLinha));
}

/** Um lançamento do usuário (com tags); null se não existir ou for de outro. */
export async function buscarLancamento(userId: string, id: number): Promise<LancamentoLinha | null> {
  const [row] = await db
    .select(colunasLancamento)
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), eq(lancamento.id, id)));
  return row ? (await comTags([paraLinha(row)]))[0] : null;
}

export function listarLancamentosDoMes(userId: string, am: AnoMes, visao: VisaoMes = "competencia") {
  return listarLancamentosDosMeses(userId, [am], visao);
}

/**
 * Contas e cartões do Despezzas (do espelho, quando houver) para ligar aos lançamentos.
 * Sem credenciais ou com o Despezzas fora do ar, a lista vem vazia: o vínculo fica só
 * com o id guardado.
 */
export async function listarOrigensDosLancamentos(userId: string): Promise<OrigemLancamento[]> {
  try {
    const [{ contas, cartoes }, ciclos] = await Promise.all([
      listarOrigens(userId),
      ciclosDosCartoes(userId).catch(() => new Map<string, CicloDoCartao>()),
    ]);
    return [
      ...contas.map((c) => ({ ...c, tipo: "conta" as const })),
      ...cartoes.map((c) => ({
        ...c,
        tipo: "cartao" as const,
        ciclo: ciclos.get(c.id)?.ciclo ?? null,
        faturaAberta: ciclos.get(c.id)?.faturaAberta ?? null,
      })),
    ];
  } catch {
    return [];
  }
}
