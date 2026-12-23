import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { caixaMovimento, despezzasSemEfeito, lancamento, lancamentoExterno } from "@/lib/db/schema";
import type { SituacaoCaixa } from "./tipos";

/**
 * Das chaves de origem informadas, as que já estão no app: no próprio lançamento
 * ou absorvidas por ele ao unificar duplicados.
 */
export async function chavesJaImportadas(userId: string, chaves: string[]) {
  const lista = [...new Set(chaves)];
  if (!lista.length) return new Set<string>();
  const [proprias, absorvidas] = await Promise.all([
    db
      .select({ chave: lancamento.externoId })
      .from(lancamento)
      .where(and(eq(lancamento.userId, userId), inArray(lancamento.externoId, lista))),
    db
      .select({ chave: lancamentoExterno.externoId })
      .from(lancamentoExterno)
      .where(and(eq(lancamentoExterno.userId, userId), inArray(lancamentoExterno.externoId, lista))),
  ]);
  return new Set([...proprias, ...absorvidas].flatMap((r) => (r.chave ? [r.chave] : [])));
}

/** Prefixos: ver `SituacaoCaixa`. */
export const origemCaixa = (chave: string) => chave;
export const origemCaixaVinculada = (chave: string) => `vinculo:${chave}`;
export const chaveCaixaFatura = (chave: string) => `caixa-fatura:${chave}`;
export const chaveCaixaSemEfeito = (chave: string) => `caixa:${chave}`;

/** Situação no fluxo de caixa de cada chave informada que está lá. */
export async function situacoesNoCaixa(userId: string, chaves: string[]) {
  const lista = [...new Set(chaves)];
  const r = new Map<string, SituacaoCaixa>();
  if (!lista.length) return r;
  const [movimentos, marcas] = await Promise.all([
    db
      .select({ origem: caixaMovimento.origem })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          inArray(caixaMovimento.origem, [...lista.map(origemCaixa), ...lista.map(origemCaixaVinculada)]),
        ),
      ),
    db
      .select({ chave: despezzasSemEfeito.chave })
      .from(despezzasSemEfeito)
      .where(
        and(
          eq(despezzasSemEfeito.userId, userId),
          inArray(despezzasSemEfeito.chave, [...lista.map(chaveCaixaFatura), ...lista.map(chaveCaixaSemEfeito)]),
        ),
      ),
  ]);
  for (const { origem } of movimentos) {
    if (!origem) continue;
    if (origem.startsWith("vinculo:")) r.set(origem.slice("vinculo:".length), "vinculado");
    else r.set(origem, "criado");
  }
  for (const { chave } of marcas) {
    if (chave.startsWith("caixa-fatura:")) r.set(chave.slice("caixa-fatura:".length), "fatura");
    else r.set(chave.slice("caixa:".length), "sem_efeito");
  }
  return r;
}
