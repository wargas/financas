import "server-only";

import axios from "axios";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { despezzasCache, despezzasCredencial } from "@/lib/db/schema";
import { cifrar } from "@/lib/cripto";
import { clienteCom, contaDespezzas } from "@/lib/despezzas";
import { apagarEspelho } from "@/lib/espelho/sincronizar";
import { ErroDeUsuario } from "@/lib/resultado";

/** O que a tela de configurações mostra das credenciais (nunca o segredo). */
export type CredencialDespezzas = {
  tokenFinal: string;
  conta: string | null;
  atualizadoEm: string;
};

export async function credencialDespezzas(
  userId: string,
): Promise<CredencialDespezzas | null> {
  const [c] = await db
    .select({
      tokenFinal: despezzasCredencial.tokenFinal,
      conta: despezzasCredencial.conta,
      atualizadoEm: despezzasCredencial.atualizadoEm,
    })
    .from(despezzasCredencial)
    .where(eq(despezzasCredencial.userId, userId));
  return c ? { ...c, atualizadoEm: c.atualizadoEm.toISOString() } : null;
}

const entrada = z.object({
  token: z.string().trim().min(1, "Informe o token").max(200),
  secret: z.string().trim().min(1, "Informe o secret").max(200),
});

/**
 * Confere as credenciais no Despezzas (GET /v1/me) e guarda cifradas. Ao trocar de
 * conta, o cache das faturas e o espelho do usuário são apagados (eram da conta
 * anterior).
 */
export async function salvarCredencialDespezzas(
  userId: string,
  input: z.input<typeof entrada>,
) {
  const { token, secret } = entrada.parse(input);
  let conta: Awaited<ReturnType<typeof contaDespezzas>>;
  try {
    conta = await contaDespezzas(clienteCom(token, secret));
  } catch (e) {
    const status = axios.isAxiosError(e) ? e.response?.status : undefined;
    throw new ErroDeUsuario(
      status === 401 || status === 403
        ? "O Despezzas recusou essas credenciais. Confira o token e o secret."
        : "Não foi possível conferir as credenciais no Despezzas. Tente de novo.",
    );
  }
  const descricao =
    [conta.nome, conta.email && `(${conta.email})`]
      .filter(Boolean)
      .join(" ")
      .slice(0, 200) || null;

  const [anterior] = await db
    .select({ conta: despezzasCredencial.conta })
    .from(despezzasCredencial)
    .where(eq(despezzasCredencial.userId, userId));
  const valores = {
    tokenCifrado: cifrar(token),
    secretCifrado: cifrar(secret),
    tokenFinal: token.slice(-4),
    conta: descricao,
    atualizadoEm: new Date(),
  };
  await db.transaction(async (tx) => {
    await tx
      .insert(despezzasCredencial)
      .values({ userId, ...valores })
      .onDuplicateKeyUpdate({ set: valores });
    if (anterior && anterior.conta !== descricao)
      await tx.delete(despezzasCache).where(eq(despezzasCache.userId, userId));
  });
  if (anterior && anterior.conta !== descricao) await apagarEspelho(userId);
  return { conta: descricao };
}

/** Remove as credenciais, o cache das faturas e o espelho do usuário. */
export async function removerCredencialDespezzas(userId: string) {
  await db.transaction(async (tx) => {
    await tx
      .delete(despezzasCredencial)
      .where(eq(despezzasCredencial.userId, userId));
    await tx.delete(despezzasCache).where(eq(despezzasCache.userId, userId));
  });
  await apagarEspelho(userId);
}
