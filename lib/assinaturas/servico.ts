import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { assinatura } from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";
import type { AssinaturaEntrada } from "./tipos";

const assinaturaSchema = z.object({
  descricao: z.string().trim().min(1, "Informe a descrição").max(150),
  valor: z
    .number({ error: "Informe o valor mensal" })
    .positive("Informe o valor mensal")
    .max(1_000_000_000),
  diaVencimento: z
    .number({ error: "Informe o dia do vencimento" })
    .int("Dia do vencimento inválido")
    .min(1, "O dia do vencimento vai de 1 a 31")
    .max(31, "O dia do vencimento vai de 1 a 31"),
});

export async function salvarAssinatura(
  userId: string,
  input: AssinaturaEntrada,
) {
  const d = assinaturaSchema.parse(input);
  const valores = {
    descricao: d.descricao,
    valorCentavos: Math.round(d.valor * 100),
    diaVencimento: d.diaVencimento,
  };
  if (input.id) {
    // affectedRows do MySQL não conta linhas sem mudança: confere o dono antes.
    const [existe] = await db
      .select({ id: assinatura.id })
      .from(assinatura)
      .where(and(eq(assinatura.id, input.id), eq(assinatura.userId, userId)));
    if (!existe) throw new ErroDeUsuario("Assinatura não encontrada");
    await db
      .update(assinatura)
      .set(valores)
      .where(and(eq(assinatura.id, input.id), eq(assinatura.userId, userId)));
  } else {
    await db.insert(assinatura).values({ ...valores, userId });
  }
}

export async function excluirAssinatura(userId: string, id: number) {
  const [r] = await db
    .delete(assinatura)
    .where(and(eq(assinatura.id, id), eq(assinatura.userId, userId)));
  if (!r.affectedRows) throw new ErroDeUsuario("Assinatura não encontrada");
}
