import "server-only";

import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { categoria, lancamento } from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";
import { categoriaDoUsuario } from "./guard";
import { CATEGORIAS_PADRAO } from "./tipos";

const nomeSchema = z.string().trim().min(1, "Informe o nome").max(100);

export async function salvarCategoria(
  userId: string,
  input: { id?: number; nome: string; tipo: string },
) {
  const dados = z
    .object({ nome: nomeSchema, tipo: z.enum(["receita", "despesa"]) })
    .parse(input);
  if (input.id) {
    const cat = await categoriaDoUsuario(userId, input.id);
    await db.update(categoria).set(dados).where(eq(categoria.id, cat.id));
  } else {
    await db.insert(categoria).values({ ...dados, userId });
  }
}

export async function renomearCategoria(
  userId: string,
  categoriaId: number,
  nome: string,
) {
  const cat = await categoriaDoUsuario(userId, categoriaId);
  await db
    .update(categoria)
    .set({ nome: nomeSchema.parse(nome) })
    .where(eq(categoria.id, cat.id));
}

export async function excluirCategoria(userId: string, categoriaId: number) {
  const cat = await categoriaDoUsuario(userId, categoriaId);
  const [{ n }] = await db
    .select({ n: count() })
    .from(lancamento)
    .where(eq(lancamento.categoriaId, cat.id));
  if (n > 0) {
    throw new ErroDeUsuario(
      `Esta categoria tem ${n} lançamento(s). Mude a categoria deles ou exclua-os antes.`,
    );
  }
  await db.delete(categoria).where(eq(categoria.id, cat.id)); // metas caem em cascata
}

/** Cria o conjunto inicial de categorias (só se o usuário ainda não tem nenhuma). */
export async function criarCategoriasPadrao(userId: string) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(categoria)
    .where(eq(categoria.userId, userId));
  if (n > 0) throw new ErroDeUsuario("Você já tem categorias cadastradas.");
  await db
    .insert(categoria)
    .values(CATEGORIAS_PADRAO.map((c, ordem) => ({ ...c, ordem, userId })));
}
