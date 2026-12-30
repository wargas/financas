import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { preferenciaUsuario } from "../db/schema";
import {
  JANELA_CONCILIACAO_MAXIMA,
  JANELA_CONCILIACAO_PADRAO,
} from "../importacao/tipos";

export type Preferencias = {
  /** Dias antes ou depois para casar um lançamento com um item do Despezzas. */
  janelaConciliacao: number;
};

const PADRAO: Preferencias = { janelaConciliacao: JANELA_CONCILIACAO_PADRAO };

export async function preferencias(userId: string): Promise<Preferencias> {
  const [p] = await db
    .select({ janelaConciliacao: preferenciaUsuario.janelaConciliacao })
    .from(preferenciaUsuario)
    .where(eq(preferenciaUsuario.userId, userId));
  return p ?? PADRAO;
}

/** Intervalo, em dias, usado para conciliar e importar (antes ou depois da data). */
export async function janelaConciliacao(userId: string) {
  return (await preferencias(userId)).janelaConciliacao;
}

const entrada = z.object({
  janelaConciliacao: z.coerce
    .number({ error: "Informe o número de dias." })
    .int("Informe um número inteiro de dias.")
    .min(0, "O intervalo não pode ser negativo.")
    .max(
      JANELA_CONCILIACAO_MAXIMA,
      `O intervalo pode ter no máximo ${JANELA_CONCILIACAO_MAXIMA} dias.`,
    ),
});

export async function salvarPreferencias(
  userId: string,
  input: z.input<typeof entrada>,
) {
  const valores = { ...entrada.parse(input), atualizadoEm: new Date() };
  await db
    .insert(preferenciaUsuario)
    .values({ userId, ...valores })
    .onDuplicateKeyUpdate({ set: valores });
}
