import "server-only";

import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  estoqueMovimento,
  estoquePlano,
  estoquePlanoItem,
  estoqueProduto,
} from "@/lib/db/schema";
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

/** Garante que todos os produtos existem e são do usuário. */
async function conferirProdutos(userId: string, ids: number[]) {
  if (!ids.length) return;
  const [{ n }] = await db
    .select({ n: count() })
    .from(estoqueProduto)
    .where(
      and(eq(estoqueProduto.userId, userId), inArray(estoqueProduto.id, ids)),
    );
  if (n !== ids.length) throw new ErroDeUsuario("Produto não encontrado");
}

/** Plano do usuário que ainda não virou compra. */
async function planoEmAberto(userId: string, planoId: number) {
  const [plano] = await db
    .select({ id: estoquePlano.id, compradoEm: estoquePlano.compradoEm })
    .from(estoquePlano)
    .where(and(eq(estoquePlano.id, planoId), eq(estoquePlano.userId, userId)));
  if (!plano) throw new ErroDeUsuario("Planejamento não encontrado");
  if (plano.compradoEm)
    throw new ErroDeUsuario("Este planejamento já virou compra");
  return plano;
}

/**
 * Registra compras (somam ao saldo) ou a apuração do dia (saldo contado de cada produto).
 * Cada produto aparece uma vez; a compra precisa de quantidade maior que zero.
 * Com `planoId`, a compra conclui esse planejamento (que passa a constar como comprado).
 */
export async function registrarMovimentos(
  userId: string,
  input: {
    tipo: string;
    data: string;
    itens: { produtoId: number; quantidade: number }[];
    planoId?: number;
  },
) {
  const { tipo, data, itens } = registroSchema.parse(input);
  const ids = [...new Set(itens.map((i) => i.produtoId))];
  if (ids.length !== itens.length)
    throw new ErroDeUsuario("Produto repetido na lista");
  if (tipo === "compra" && itens.some((i) => i.quantidade <= 0)) {
    throw new ErroDeUsuario("A quantidade comprada precisa ser maior que zero");
  }
  await conferirProdutos(userId, ids);
  const planoId =
    input.planoId === undefined
      ? undefined
      : z.number().int().positive().parse(input.planoId);
  if (planoId !== undefined) {
    if (tipo !== "compra")
      throw new ErroDeUsuario("Só uma compra conclui um planejamento");
    await planoEmAberto(userId, planoId);
  }
  await db.transaction(async (tx) => {
    await tx.insert(estoqueMovimento).values(
      itens.map((i) => ({
        userId,
        produtoId: i.produtoId,
        data,
        tipo,
        quantidadeMilesimos: Math.round(i.quantidade * 1000),
      })),
    );
    if (planoId !== undefined) {
      // Condição em compradoEm: se dois envios correrem juntos, só um conclui.
      const [r] = await tx
        .update(estoquePlano)
        .set({ compradoEm: data })
        .where(
          and(eq(estoquePlano.id, planoId), isNull(estoquePlano.compradoEm)),
        );
      if (!r.affectedRows)
        throw new ErroDeUsuario("Este planejamento já virou compra");
    }
  });
  return { quantos: itens.length };
}

const planoSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome").max(100),
  itens: z
    .array(
      z.object({
        produtoId: z.number().int().positive(),
        quantidade: z
          .number()
          .finite()
          .positive("A quantidade precisa ser maior que zero")
          .max(1_000_000),
      }),
    )
    .min(1, "Informe a quantidade de pelo menos um produto"),
});

/** Cria ou edita (só enquanto não virou compra) uma compra planejada. */
export async function salvarPlano(
  userId: string,
  input: {
    id?: number;
    nome: string;
    itens: { produtoId: number; quantidade: number }[];
  },
) {
  const { nome, itens } = planoSchema.parse(input);
  const ids = [...new Set(itens.map((i) => i.produtoId))];
  if (ids.length !== itens.length)
    throw new ErroDeUsuario("Produto repetido na lista");
  await conferirProdutos(userId, ids);
  if (input.id) await planoEmAberto(userId, input.id);
  return db.transaction(async (tx) => {
    let planoId = input.id;
    // Ao editar, os produtos que continuam na lista mantêm a marcação de "pego".
    let pegos = new Set<number>();
    if (planoId) {
      const antes = await tx
        .select({ produtoId: estoquePlanoItem.produtoId })
        .from(estoquePlanoItem)
        .where(
          and(
            eq(estoquePlanoItem.planoId, planoId),
            eq(estoquePlanoItem.pego, true),
          ),
        );
      pegos = new Set(antes.map((i) => i.produtoId));
      await tx
        .update(estoquePlano)
        .set({ nome })
        .where(eq(estoquePlano.id, planoId));
      await tx
        .delete(estoquePlanoItem)
        .where(eq(estoquePlanoItem.planoId, planoId));
    } else {
      const [r] = await tx
        .insert(estoquePlano)
        .values({ userId, nome })
        .$returningId();
      planoId = r.id;
    }
    await tx.insert(estoquePlanoItem).values(
      itens.map((i) => ({
        planoId: planoId!,
        produtoId: i.produtoId,
        quantidadeMilesimos: Math.round(i.quantidade * 1000),
        pego: pegos.has(i.produtoId),
      })),
    );
    return { id: planoId };
  });
}

/** Marca (ou desmarca) um item do planejamento como já pego no mercado. */
export async function marcarItemPego(
  userId: string,
  input: { planoId: number; produtoId: number; pego: boolean },
) {
  const { planoId, produtoId, pego } = z
    .object({
      planoId: z.number().int().positive(),
      produtoId: z.number().int().positive(),
      pego: z.boolean(),
    })
    .parse(input);
  await planoEmAberto(userId, planoId);
  const [r] = await db
    .update(estoquePlanoItem)
    .set({ pego })
    .where(
      and(
        eq(estoquePlanoItem.planoId, planoId),
        eq(estoquePlanoItem.produtoId, produtoId),
      ),
    );
  if (!r.affectedRows) throw new ErroDeUsuario("Item não está no planejamento");
}

/** Exclui o planejamento (as compras já registradas a partir dele continuam no estoque). */
export async function excluirPlano(userId: string, planoId: number) {
  const [r] = await db
    .delete(estoquePlano)
    .where(and(eq(estoquePlano.id, planoId), eq(estoquePlano.userId, userId)));
  if (!r.affectedRows) throw new ErroDeUsuario("Planejamento não encontrado");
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
