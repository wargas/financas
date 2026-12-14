import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { lancamento, lancamentoExterno } from "@/lib/db/schema";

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
