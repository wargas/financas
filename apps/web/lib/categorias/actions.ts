"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "@financas/core/categorias/servico";

export async function salvarCategoria(input: { id?: number; nome: string; tipo: string }) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarCategoria(user.id, input);
    refresh();
  });
}

export async function renomearCategoria(categoriaId: number, nome: string) {
  return executar(async () => {
    const user = await requireUser();
    await servico.renomearCategoria(user.id, categoriaId, nome);
  });
}

export async function excluirCategoria(categoriaId: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirCategoria(user.id, categoriaId);
    refresh();
  });
}

/** Cria o conjunto inicial de categorias (só se o usuário ainda não tem nenhuma). */
export async function criarCategoriasPadrao() {
  return executar(async () => {
    const user = await requireUser();
    await servico.criarCategoriasPadrao(user.id);
    refresh();
  });
}
