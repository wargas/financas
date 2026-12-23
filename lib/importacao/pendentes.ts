import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasCache, despezzasSemEfeito } from "@/lib/db/schema";
import { buscarTransacoes, SemCredenciaisDespezzas } from "@/lib/despezzas";
import { hojeISO, somarDiasISO } from "@/lib/datas";
import { chavesJaImportadas, situacoesNoCaixa } from "./chaves";
import { montarItens } from "./despezzas";
import type { Pendente, PendentesImportacao } from "./tipos";

/**
 * Quantos dias para trás procurar lançamentos ainda não importados. Mais que o
 * período padrão da importação: o banco às vezes manda compras com alguns dias
 * de atraso, já com a data antiga.
 */
export const DIAS_AVISO = 7;

/** Quanto tempo a consulta ao Despezzas fica guardada antes de repetir. */
const VALIDADE_MS = 10 * 60 * 1000;

const CHAVE_CACHE = "importar:candidatos";

type Candidato = Pendente & { relacionadas: string[] };
type Guardado = { de: string; ate: string; itens: Candidato[] };

/** Itens "normais" do período (sem faturas, transferências e saldos), do Despezzas. */
async function candidatos(userId: string, de: string, ate: string) {
  const [cache] = await db
    .select({ dados: despezzasCache.dados, em: despezzasCache.atualizadoEm })
    .from(despezzasCache)
    .where(
      and(
        eq(despezzasCache.userId, userId),
        eq(despezzasCache.chave, CHAVE_CACHE),
      ),
    );
  const guardado = cache?.dados as Guardado | undefined;
  if (
    guardado &&
    guardado.de === de &&
    guardado.ate === ate &&
    Date.now() - cache.em.getTime() < VALIDADE_MS
  )
    return guardado.itens;

  const itens = (
    await montarItens(userId, await buscarTransacoes(userId, { de, ate }))
  )
    .filter((i) => i.natureza === "normal")
    .map((i): Candidato => ({
      chave: i.chave,
      titulo: i.titulo,
      data: i.data,
      valor: i.valor,
      tipo: i.tipo,
      // Como na importação: está no app se o item ou a compra à vista dele
      // estiver (outra parcela importada sozinha não conta).
      relacionadas: i.compra ? [i.chave, i.compra.chave] : [i.chave],
    }));
  const dados: Guardado = { de, ate, itens };
  await db
    .insert(despezzasCache)
    .values({ userId, chave: CHAVE_CACHE, dados, atualizadoEm: new Date() })
    .onDuplicateKeyUpdate({ set: { dados, atualizadoEm: new Date() } });
  return itens;
}

/**
 * Lançamentos dos últimos DIAS_AVISO dias no Despezzas que ainda não foram
 * importados nem marcados "sem efeito". O que já está no app é conferido sempre
 * no banco, então importar some com o aviso na hora. Sem credenciais ou com
 * erro no Despezzas, null (o aviso só não aparece).
 */
export async function pendentesDeImportar(
  userId: string,
): Promise<PendentesImportacao | null> {
  const ate = hojeISO();
  const de = somarDiasISO(ate, -(DIAS_AVISO - 1));
  try {
    const lista = await candidatos(userId, de, ate);
    if (!lista.length) return { de, ate, itens: [] };
    const [importadas, semEfeito, noCaixa] = await Promise.all([
      chavesJaImportadas(
        userId,
        lista.flatMap((c) => c.relacionadas),
      ),
      db
        .select({ chave: despezzasSemEfeito.chave })
        .from(despezzasSemEfeito)
        .where(
          and(
            eq(despezzasSemEfeito.userId, userId),
            inArray(
              despezzasSemEfeito.chave,
              lista.map((c) => c.chave),
            ),
          ),
        )
        .then((r) => new Set(r.map((x) => x.chave))),
      // Conciliado só no fluxo de caixa (ex.: pagamento de fatura): já foi tratado.
      situacoesNoCaixa(
        userId,
        lista.map((c) => c.chave),
      ),
    ]);
    const itens = lista
      .filter(
        (c) =>
          !semEfeito.has(c.chave) &&
          !noCaixa.has(c.chave) &&
          !c.relacionadas.some((k) => importadas.has(k)),
      )
      .map(({ chave, titulo, data, valor, tipo }) => ({
        chave,
        titulo,
        data,
        valor,
        tipo,
      }));
    return { de, ate, itens };
  } catch (e) {
    if (!(e instanceof SemCredenciaisDespezzas)) console.error(e);
    return null;
  }
}
