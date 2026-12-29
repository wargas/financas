"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "@financas/core/regras/servico";

export async function salvarRegra(input: {
  termo: string;
  categoriaId: number;
}) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.salvarRegra(user.id, input);
    refresh();
    return r;
  });
}

export async function excluirRegra(id: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirRegra(user.id, id);
    refresh();
  });
}

export async function aplicarRegra(id: number) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.aplicarRegra(user.id, id);
    refresh();
    return r;
  });
}

/** As regras para sugerir a categoria enquanto se digita um lançamento. */
export async function regrasParaSugestao() {
  return executar(async () => {
    const user = await requireUser();
    return (await servico.regrasBase(user.id)).map(
      ({ id, termo, categoriaId, tipo }) => ({ id, termo, categoriaId, tipo }),
    );
  });
}
