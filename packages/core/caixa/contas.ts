import "server-only";
import { count, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { caixaMovimento } from "../db/schema";
import { listarOrigens, mensagemErroDespezzas } from "../despezzas";
import { ErroDeUsuario } from "../erros";
import type { ContaCaixa } from "./tipos";

/** Contas do Despezzas (do espelho, quando houver) que o caixa usa. */
export async function contasDoCaixa(userId: string): Promise<ContaCaixa[]> {
  return (await listarOrigens(userId)).contas;
}

/** As contas, ou lista vazia se o Despezzas não responder (a tela segue sem os nomes). */
export async function contasDoCaixaOuVazio(userId: string) {
  try {
    return await contasDoCaixa(userId);
  } catch (e) {
    console.error(e);
    return [];
  }
}

async function contasOuErro(userId: string) {
  try {
    return await contasDoCaixa(userId);
  } catch (e) {
    throw e instanceof ErroDeUsuario
      ? e
      : new ErroDeUsuario(mensagemErroDespezzas(e));
  }
}

/** Confere que as contas existem no Despezzas do usuário. */
export async function validarContas(userId: string, ids: string[]) {
  const contas = await contasOuErro(userId);
  for (const id of ids)
    if (!contas.some((c) => c.id === id))
      throw new ErroDeUsuario("Conta não encontrada no Despezzas");
}

/**
 * Conta para o que entra no caixa sem conta escolhida (lançamentos, faturas, MCP):
 * a mais usada no caixa; sem nenhuma, a primeira do Despezzas.
 */
export async function contaPadrao(userId: string): Promise<string> {
  const [maisUsada] = await db
    .select({ contaId: caixaMovimento.contaId, n: count() })
    .from(caixaMovimento)
    .where(eq(caixaMovimento.userId, userId))
    .groupBy(caixaMovimento.contaId)
    .orderBy(desc(count()))
    .limit(1);
  if (maisUsada) return maisUsada.contaId;
  const [primeira] = await contasOuErro(userId);
  if (!primeira)
    throw new ErroDeUsuario(
      "Nenhuma conta no Despezzas: cadastre uma para usar o fluxo de caixa.",
    );
  return primeira.id;
}

/** A conta informada (validada) ou, sem ela, a padrão. */
export async function contaOuPadrao(userId: string, contaId?: string | null) {
  if (!contaId) return contaPadrao(userId);
  await validarContas(userId, [contaId]);
  return contaId;
}

/** A conta, se existe entre estas; senão null. */
export function contaConhecida(
  contas: { id: string }[],
  contaId: string | null | undefined,
) {
  return contaId && contas.some((c) => c.id === contaId) ? contaId : null;
}
