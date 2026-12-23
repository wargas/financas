import "server-only";

import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { cartaoEscolhido } from "@/lib/assinaturas/servico";
import { mesValido } from "@/lib/datas";
import { db } from "@/lib/db";
import {
  compraParcelaAjuste,
  compraParcelaPaga,
  compraParcelada,
} from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";
import {
  MAX_DESLOCAMENTO,
  MAX_PARCELAS,
  type CompraParceladaEntrada,
} from "./tipos";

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
    // Com menos parcelas, ajustes e marcas das que deixaram de existir saem.
    await db
      .delete(compraParcelaAjuste)
      .where(
        and(
          eq(compraParcelaAjuste.compraId, input.id),
          gt(compraParcelaAjuste.parcela, d.quantidade),
        ),
      );
    await db
      .delete(compraParcelaPaga)
      .where(
        and(
          eq(compraParcelaPaga.compraId, input.id),
          gt(compraParcelaPaga.parcela, d.quantidade),
        ),
      );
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

const parcelaSchema = z.object({
  compraId: z.number().int().positive(),
  parcela: z.number().int().min(1).max(MAX_PARCELAS),
});

async function parcelaDoUsuario(
  userId: string,
  input: { compraId: number; parcela: number },
) {
  const d = parcelaSchema.parse(input);
  const [compra] = await db
    .select({ quantidade: compraParcelada.quantidade })
    .from(compraParcelada)
    .where(
      and(
        eq(compraParcelada.id, d.compraId),
        eq(compraParcelada.userId, userId),
      ),
    );
  if (!compra) throw new ErroDeUsuario("Compra parcelada não encontrada");
  if (d.parcela > compra.quantidade)
    throw new ErroDeUsuario("Parcela não encontrada");
  return d;
}

async function ajusteDaParcela(
  userId: string,
  input: { compraId: number; parcela: number },
) {
  const d = await parcelaDoUsuario(userId, input);
  return and(
    eq(compraParcelaAjuste.compraId, d.compraId),
    eq(compraParcelaAjuste.parcela, d.parcela),
  );
}

/**
 * Leva uma parcela para o mês anterior (-1) ou seguinte (1), sem mexer nas
 * outras. Devolve o novo deslocamento em relação ao mês original.
 */
export async function moverParcela(
  userId: string,
  input: { compraId: number; parcela: number; meses: number },
) {
  const meses = z.union([z.literal(-1), z.literal(1)]).parse(input.meses);
  const onde = await ajusteDaParcela(userId, input);
  const [atual] = await db
    .select({ deslocamento: compraParcelaAjuste.deslocamento })
    .from(compraParcelaAjuste)
    .where(onde);
  const novo = (atual?.deslocamento ?? 0) + meses;
  if (Math.abs(novo) > MAX_DESLOCAMENTO)
    throw new ErroDeUsuario(
      `Uma parcela fica no máximo ${MAX_DESLOCAMENTO} meses fora do mês original`,
    );
  if (novo === 0) await db.delete(compraParcelaAjuste).where(onde);
  else if (atual)
    await db
      .update(compraParcelaAjuste)
      .set({ deslocamento: novo })
      .where(onde);
  else
    await db.insert(compraParcelaAjuste).values({
      compraId: input.compraId,
      parcela: input.parcela,
      deslocamento: novo,
    });
  return novo;
}

/** Volta a parcela para o mês original. */
export async function restaurarParcela(
  userId: string,
  input: { compraId: number; parcela: number },
) {
  await db
    .delete(compraParcelaAjuste)
    .where(await ajusteDaParcela(userId, input));
}

/** Marca (ou desmarca) a parcela como paga. */
export async function marcarParcelaPaga(
  userId: string,
  input: { compraId: number; parcela: number; paga: boolean },
) {
  const paga = z.boolean().parse(input.paga);
  const d = await parcelaDoUsuario(userId, input);
  if (paga)
    await db
      .insert(compraParcelaPaga)
      .values({ compraId: d.compraId, parcela: d.parcela })
      .onDuplicateKeyUpdate({ set: { parcela: d.parcela } });
  else
    await db
      .delete(compraParcelaPaga)
      .where(
        and(
          eq(compraParcelaPaga.compraId, d.compraId),
          eq(compraParcelaPaga.parcela, d.parcela),
        ),
      );
}
