"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "@financas/core/planejamento/servico";

/** Grava o valor planejado (em reais) de uma categoria em um ou mais meses. */
export async function salvarMetas(categoriaId: number, ano: number, meses: number[], valorReais: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarMetas(user.id, categoriaId, ano, meses, valorReais);
  });
}

/** Copia as metas de um ano para outro, sem sobrescrever o que já existe no destino. */
export async function copiarAno(origem: number, destino: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.copiarAno(user.id, origem, destino);
    refresh();
  });
}

/** Quantas metas a cópia de um ano para outro criaria (e quantas já existem). */
export async function previaCopiaAno(origem: number, destino: number) {
  return executar(async () => {
    const user = await requireUser();
    return servico.previaCopiaAno(user.id, origem, destino);
  });
}
