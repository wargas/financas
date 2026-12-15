import "server-only";

import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { estoqueMovimento, estoqueProduto } from "@/lib/db/schema";
import { diaValido } from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import { PRODUTOS_SUGERIDOS, UNIDADES } from "./tipos";

const produtoSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome").max(100),
  unidade: z.enum(Object.keys(UNIDADES) as [string, ...string[]]),
});

function nomeRepetido(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "ER_DUP_ENTRY" || err?.cause?.code === "ER_DUP_ENTRY";
}

export async function salvarProduto(
  userId: string,
  input: { id?: number; nome: string; unidade: string },
) {
  const dados = produtoSchema.parse(input);
  try {
    if (input.id) {
      const r = await db
        .update(estoqueProduto)
        .set(dados)
        .where(
          and(
            eq(estoqueProduto.id, input.id),
            eq(estoqueProduto.userId, userId),
          ),
        );
      if (!r[0].affectedRows) throw new ErroDeUsuario("Produto não encontrado");
    } else {
      await db.insert(estoqueProduto).values({ ...dados, userId });
    }
  } catch (e) {
    if (nomeRepetido(e))
      throw new ErroDeUsuario(`Já existe um produto chamado "${dados.nome}".`);
    throw e;
  }
}

/** Exclui o produto e todo o seu histórico. */
export async function excluirProduto(userId: string, produtoId: number) {
  const r = await db
    .delete(estoqueProduto)
    .where(
      and(eq(estoqueProduto.id, produtoId), eq(estoqueProduto.userId, userId)),
    );
  if (!r[0].affectedRows) throw new ErroDeUsuario("Produto não encontrado");
}

/** Cadastra uma lista inicial de produtos comuns (só se ainda não há nenhum). */
export async function criarProdutosSugeridos(userId: string) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(estoqueProduto)
    .where(eq(estoqueProduto.userId, userId));
  if (n > 0) throw new ErroDeUsuario("Você já tem produtos cadastrados.");
  await db
    .insert(estoqueProduto)
    .values(PRODUTOS_SUGERIDOS.map((p) => ({ ...p, userId })));
}

const registroSchema = z.object({
  tipo: z.enum(["compra", "apuracao"]),
  data: z.string().refine((d) => diaValido(d) !== null, "Data inválida"),
  itens: z
    .array(
      z.object({
        produtoId: z.number().int().positive(),
        quantidade: z.number().finite().min(0).max(1_000_000),
      }),
    )
    .min(1, "Informe a quantidade de pelo menos um produto"),
});

/**
 * Registra compras (somam ao saldo) ou a apuração do dia (saldo contado de cada produto).
 * Cada produto aparece uma vez; a compra precisa de quantidade maior que zero.
 */
export async function registrarMovimentos(
  userId: string,
  input: {
    tipo: string;
    data: string;
    itens: { produtoId: number; quantidade: number }[];
  },
) {
  const { tipo, data, itens } = registroSchema.parse(input);
  const ids = [...new Set(itens.map((i) => i.produtoId))];
  if (ids.length !== itens.length)
    throw new ErroDeUsuario("Produto repetido na lista");
  if (tipo === "compra" && itens.some((i) => i.quantidade <= 0)) {
    throw new ErroDeUsuario("A quantidade comprada precisa ser maior que zero");
  }
  const [{ n }] = await db
    .select({ n: count() })
    .from(estoqueProduto)
    .where(
      and(eq(estoqueProduto.userId, userId), inArray(estoqueProduto.id, ids)),
    );
  if (n !== ids.length) throw new ErroDeUsuario("Produto não encontrado");
  await db.insert(estoqueMovimento).values(
    itens.map((i) => ({
      userId,
      produtoId: i.produtoId,
      data,
      tipo,
      quantidadeMilesimos: Math.round(i.quantidade * 1000),
    })),
  );
  return { quantos: itens.length };
}

export async function excluirMovimento(userId: string, movimentoId: number) {
  const r = await db
    .delete(estoqueMovimento)
    .where(
      and(
        eq(estoqueMovimento.id, movimentoId),
        eq(estoqueMovimento.userId, userId),
      ),
    );
  if (!r[0].affectedRows) throw new ErroDeUsuario("Movimento não encontrado");
}
