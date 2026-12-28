import "server-only";

import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  categoria,
  lancamento,
  lancamentoExterno,
  lancamentoFatura,
} from "@/lib/db/schema";
import {
  colunasLancamento,
  comTags,
  paraLinha,
} from "@/lib/lancamentos/queries";
import type { LancamentoLinha } from "@/lib/lancamentos/tipos";
import { somarMesesFatura } from "./ciclo";

// Compras das faturas como estão no app: lançamentos no cartão (forma "cartão" e
// origem = o cartão) ligados às faturas (lancamento_fatura), cada um com a parte
// do valor que cai em cada fatura.

const noCartao = (userId: string, cartaoId?: string) =>
  and(
    eq(lancamento.userId, userId),
    eq(lancamento.formaPagamento, "cartao"),
    cartaoId ? eq(lancamento.origemId, cartaoId) : undefined,
  );

/** Parte de uma compra numa fatura. */
export type NaFatura = {
  /** Em reais; negativo nas receitas (estornos, reembolsos), que abatem. */
  valor: number;
  /** As parcelas da compra nesta fatura (mais de uma = antecipadas). */
  parcelas: number[];
  totalParcelas: number;
};

export type CompraNaFatura = LancamentoLinha & { naFatura: NaFatura };

/** Compras da fatura do cartão no mês (YYYY-MM do vencimento), por data. */
export async function comprasNoApp(
  userId: string,
  cartaoId: string,
  mes: string,
): Promise<CompraNaFatura[]> {
  const rows = await db
    .select({
      l: colunasLancamento,
      parte: {
        centavos: lancamentoFatura.valorCentavos,
        parcela: lancamentoFatura.parcela,
        total: lancamentoFatura.totalParcelas,
      },
    })
    .from(lancamentoFatura)
    .innerJoin(lancamento, eq(lancamento.id, lancamentoFatura.lancamentoId))
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        noCartao(userId, cartaoId),
        eq(lancamentoFatura.faturaMes, `${mes}-01`),
      ),
    )
    .orderBy(
      asc(lancamento.data),
      asc(lancamento.id),
      asc(lancamentoFatura.parcela),
    );
  // Parcelas da mesma compra nesta fatura (antecipadas) viram uma linha só.
  const porLancamento = new Map<number, (typeof rows)[number][]>();
  for (const r of rows)
    porLancamento.set(r.l.id, [...(porLancamento.get(r.l.id) ?? []), r]);
  const grupos = [...porLancamento.values()];
  const linhas = await comTags(grupos.map((g) => paraLinha(g[0].l)));
  return linhas.map((l, i) => ({
    ...l,
    naFatura: {
      valor:
        ((l.tipo === "receita" ? -1 : 1) *
          grupos[i].reduce((s, r) => s + r.parte.centavos, 0)) /
        100,
      parcelas: grupos[i].map((r) => r.parte.parcela).sort((a, b) => a - b),
      totalParcelas: grupos[i][0].parte.total,
    },
  }));
}

/**
 * Soma das compras de uma fatura (sem as "sem efeito") e quanto dela vem de compras
 * à vista (uma parcela) e de parceladas, com quantas de cada.
 */
export function resumoDaFatura(compras: CompraNaFatura[]) {
  const centavos = (v: number) => Math.round(v * 100);
  const contam = compras.filter((c) => !c.semEfeito);
  const parceladas = contam.filter((c) => c.naFatura.totalParcelas > 1);
  const soma = contam.reduce((s, c) => s + centavos(c.naFatura.valor), 0);
  const parcelado = parceladas.reduce(
    (s, c) => s + centavos(c.naFatura.valor),
    0,
  );
  return {
    soma: soma / 100,
    aVista: {
      valor: (soma - parcelado) / 100,
      compras: contam.length - parceladas.length,
    },
    parceladas: { valor: parcelado / 100, compras: parceladas.length },
  };
}

/**
 * Soma no app de cada fatura dos meses (YYYY-MM), por "<cartão>:<mês>", sem os
 * "sem efeito". Faturas sem compras no app ficam de fora.
 */
export async function totaisNoApp(userId: string, meses: string[]) {
  if (!meses.length) return {};
  const ordenados = [...meses].sort();
  const rows = await db
    .select({
      cartaoId: lancamento.origemId,
      fatura: lancamentoFatura.faturaMes,
      total: sql<string>`sum(case when ${categoria.tipo} = 'receita' then -${lancamentoFatura.valorCentavos} else ${lancamentoFatura.valorCentavos} end)`,
      qtd: sql<number>`count(distinct ${lancamento.id})`,
    })
    .from(lancamentoFatura)
    .innerJoin(lancamento, eq(lancamento.id, lancamentoFatura.lancamentoId))
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        noCartao(userId),
        eq(lancamento.semEfeito, false),
        gte(lancamentoFatura.faturaMes, `${ordenados[0]}-01`),
        lt(
          lancamentoFatura.faturaMes,
          `${somarMesesFatura(ordenados.at(-1)!, 1)}-01`,
        ),
      ),
    )
    .groupBy(lancamento.origemId, lancamentoFatura.faturaMes);
  const r: Record<string, { valor: number; compras: number }> = {};
  for (const x of rows)
    r[`${x.cartaoId}:${x.fatura.slice(0, 7)}`] = {
      valor: Number(x.total) / 100,
      compras: Number(x.qtd),
    };
  return r;
}

/**
 * Para cada chave de importação (externo_id) já no app, as faturas (YYYY-MM) do
 * lançamento que a tem (vazio = lançamento sem fatura). Chaves fora do app não vêm.
 */
export async function faturasDasChaves(userId: string, chaves: string[]) {
  const lista = [...new Set(chaves)];
  const r = new Map<string, string[]>();
  if (!lista.length) return r;
  const [proprias, absorvidas] = await Promise.all([
    db
      .select({ chave: lancamento.externoId, id: lancamento.id })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.userId, userId),
          inArray(lancamento.externoId, lista),
        ),
      ),
    db
      .select({
        chave: lancamentoExterno.externoId,
        id: lancamentoExterno.lancamentoId,
      })
      .from(lancamentoExterno)
      .where(
        and(
          eq(lancamentoExterno.userId, userId),
          inArray(lancamentoExterno.externoId, lista),
        ),
      ),
  ]);
  const todos = [...proprias, ...absorvidas];
  const faturas = new Map<number, string[]>();
  if (todos.length) {
    const rows = await db
      .select({
        id: lancamentoFatura.lancamentoId,
        mes: lancamentoFatura.faturaMes,
      })
      .from(lancamentoFatura)
      .where(
        inArray(
          lancamentoFatura.lancamentoId,
          todos.map((t) => t.id),
        ),
      )
      .orderBy(asc(lancamentoFatura.faturaMes));
    for (const f of rows)
      faturas.set(f.id, [...(faturas.get(f.id) ?? []), f.mes.slice(0, 7)]);
  }
  for (const { chave, id } of todos)
    if (chave) r.set(chave, faturas.get(id) ?? []);
  return r;
}
