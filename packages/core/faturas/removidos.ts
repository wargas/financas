import "server-only";

import { and, desc, eq, isNotNull, notInArray, sql } from "drizzle-orm";
import { db } from "../db";
import { categoria, lancamento, lancamentoFatura } from "../db/schema";
import { cartoesGuardados, type CartaoFatura } from "./despezzas";

// Cartões que saíram do Despezzas mas ainda têm compras no app. Não entram nos
// totais, na projeção nem nos alertas (faturasDosMeses só traz os do Despezzas):
// aparecem à parte, com as faturas somadas pelas compras no app.

/** Uma fatura de cartão removido: o que as compras no app somam nela. */
export type FaturaDeCartaoRemovido = {
  mes: string;
  valor: number;
  compras: number;
};

export type CartaoRemovido = {
  cartao: CartaoFatura;
  /** Faturas com compras no app, da mais recente para a mais antiga. */
  faturas: FaturaDeCartaoRemovido[];
};

/**
 * Para um cartão que nunca ficou guardado (removido antes de o app guardar os
 * removidos): só o id, sem ciclo nem banco.
 */
function semDados(id: string, n: number | null): CartaoFatura {
  return {
    id,
    nome: n === null ? "Cartão removido" : `Cartão removido ${n}`,
    banco: null,
    diaFechamento: 0,
    diaVencimento: 0,
    desde: "",
    removido: true,
  };
}

/** Os cartões removidos do Despezzas que têm compras no app, com as faturas. */
export async function cartoesRemovidos(
  userId: string,
): Promise<CartaoRemovido[]> {
  const guardados = await cartoesGuardados(userId);
  // Sem nada guardado não há como saber quais cartões existem no Despezzas.
  if (!guardados.length) return [];
  const doDespezzas = guardados.filter((c) => !c.removido).map((c) => c.id);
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
        eq(lancamento.userId, userId),
        eq(lancamento.formaPagamento, "cartao"),
        eq(lancamento.semEfeito, false),
        isNotNull(lancamento.origemId),
        doDespezzas.length
          ? notInArray(lancamento.origemId, doDespezzas)
          : undefined,
      ),
    )
    .groupBy(lancamento.origemId, lancamentoFatura.faturaMes)
    .orderBy(desc(lancamentoFatura.faturaMes));

  const porCartao = new Map<string, FaturaDeCartaoRemovido[]>();
  for (const r of rows) {
    const lista = porCartao.get(r.cartaoId!) ?? [];
    lista.push({
      mes: r.fatura.slice(0, 7),
      valor: Number(r.total) / 100,
      compras: Number(r.qtd),
    });
    porCartao.set(r.cartaoId!, lista);
  }
  const desconhecidos = [...porCartao.keys()]
    .filter((id) => !guardados.some((c) => c.id === id))
    .sort();
  return [...porCartao]
    .map(([id, faturas]) => {
      const i = desconhecidos.indexOf(id);
      const cartao =
        guardados.find((c) => c.id === id) ??
        semDados(id, desconhecidos.length > 1 ? i + 1 : null);
      return { cartao: { ...cartao, removido: true }, faturas };
    })
    .sort((a, b) => a.cartao.nome.localeCompare(b.cartao.nome, "pt-BR"));
}

/** O cartão removido do Despezzas com este id, se tiver compras no app. */
export async function cartaoRemovido(userId: string, cartaoId: string) {
  return (
    (await cartoesRemovidos(userId)).find((c) => c.cartao.id === cartaoId)
      ?.cartao ?? null
  );
}
