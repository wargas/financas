import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { cartaoEscolhido } from "@/lib/assinaturas/servico";
import { mesValido } from "@/lib/datas";
import { db } from "@/lib/db";
import { compraParcelada } from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";
import { MAX_PARCELAS, type CompraParceladaEntrada } from "./tipos";

const compraSchema = z.object({
  descricao: z.string().trim().min(1, "Informe a descrição").max(150),
  valorParcela: z
    .number({ error: "Informe o valor da parcela" })
    .positive("Informe o valor da parcela")
    .max(1_000_000_000),
  quantidade: z
    .number({ error: "Informe a quantidade de parcelas" })
    .int("Quantidade de parcelas inválida")
    .min(2, "Uma compra parcelada tem ao menos 2 parcelas")
    .max(MAX_PARCELAS, `No máximo ${MAX_PARCELAS} parcelas`),
  primeiraParcela: z
    .string()
    .refine((v) => mesValido(v), "Informe o mês da primeira parcela"),
  cartaoId: z.string().trim().min(1, "Escolha o cartão").max(64),
});

export async function salvarCompraParcelada(
  userId: string,
  input: CompraParceladaEntrada,
) {
  const d = compraSchema.parse(input);
  const valores = {
    descricao: d.descricao,
    valorParcelaCentavos: Math.round(d.valorParcela * 100),
    quantidade: d.quantidade,
    primeiraParcela: `${d.primeiraParcela}-01`,
  };
  const onde = (id: number) =>
    and(eq(compraParcelada.id, id), eq(compraParcelada.userId, userId));
  if (input.id) {
    // affectedRows do MySQL não conta linhas sem mudança: confere o dono antes.
    const [atual] = await db
      .select({
        cartaoId: compraParcelada.cartaoId,
        cartaoNome: compraParcelada.cartaoNome,
      })
      .from(compraParcelada)
      .where(onde(input.id));
    if (!atual) throw new ErroDeUsuario("Compra parcelada não encontrada");
    const cartao = await cartaoEscolhido(userId, d.cartaoId, atual);
    await db
      .update(compraParcelada)
      .set({
        ...valores,
        cartaoId: cartao.cartaoId!,
        cartaoNome: cartao.cartaoNome!,
      })
      .where(onde(input.id));
  } else {
    const cartao = await cartaoEscolhido(userId, d.cartaoId);
    await db.insert(compraParcelada).values({
      ...valores,
      cartaoId: cartao.cartaoId!,
      cartaoNome: cartao.cartaoNome!,
      userId,
    });
  }
}

export async function excluirCompraParcelada(userId: string, id: number) {
  const [r] = await db
    .delete(compraParcelada)
    .where(and(eq(compraParcelada.id, id), eq(compraParcelada.userId, userId)));
  if (!r.affectedRows)
    throw new ErroDeUsuario("Compra parcelada não encontrada");
}
