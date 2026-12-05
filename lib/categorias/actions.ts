"use server";

import { count, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { categoria, lancamento } from "@/lib/db/schema";
import { ErroDeUsuario, executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import { categoriaDoUsuario } from "./guard";
import { CATEGORIAS_PADRAO } from "./tipos";

const nomeSchema = z.string().trim().min(1, "Informe o nome").max(100);

export async function salvarCategoria(input: { id?: number; nome: string; tipo: string }) {
  return executar(async () => {
    const user = await requireUser();
    const dados = z
      .object({ nome: nomeSchema, tipo: z.enum(["receita", "despesa"]) })
      .parse(input);
    if (input.id) {
      const cat = await categoriaDoUsuario(input.id);
      await db.update(categoria).set(dados).where(eq(categoria.id, cat.id));
    } else {
      await db.insert(categoria).values({ ...dados, userId: user.id });
    }
    refresh();
  });
}

export async function renomearCategoria(categoriaId: number, nome: string) {
  return executar(async () => {
    const cat = await categoriaDoUsuario(categoriaId);
    await db.update(categoria).set({ nome: nomeSchema.parse(nome) }).where(eq(categoria.id, cat.id));
  });
}

export async function excluirCategoria(categoriaId: number) {
  return executar(async () => {
    const cat = await categoriaDoUsuario(categoriaId);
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
    refresh();
  });
}

/** Cria o conjunto inicial de categorias (só se o usuário ainda não tem nenhuma). */
export async function criarCategoriasPadrao() {
  return executar(async () => {
    const user = await requireUser();
    const [{ n }] = await db
      .select({ n: count() })
      .from(categoria)
      .where(eq(categoria.userId, user.id));
    if (n > 0) throw new ErroDeUsuario("Você já tem categorias cadastradas.");
    await db
      .insert(categoria)
      .values(CATEGORIAS_PADRAO.map((c, ordem) => ({ ...c, ordem, userId: user.id })));
    refresh();
  });
}
