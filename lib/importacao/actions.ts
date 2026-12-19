"use server";

import type { z } from "zod";
import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as conciliacao from "./conciliacao";
import * as servico from "./servico";

/** Importa os itens escolhidos (ver `servico.importarDoDespezzas`). */
export async function importarDoDespezzas(input: z.input<typeof servico.entradaImportacao>) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.importarDoDespezzas(user.id, input);
    refresh();
    return r;
  });
}

/** Marca ou desmarca transações do Despezzas como "sem efeito" (ver `servico.marcarSemEfeito`). */
export async function marcarSemEfeito(chaves: string[], semEfeito: boolean) {
  return executar(async () => {
    const user = await requireUser();
    return servico.marcarSemEfeito(user.id, chaves, semEfeito);
  });
}

/** Itens do Despezzas que podem ser o mesmo lançamento manual (ver `conciliacao`). */
export async function candidatosConciliacao(lancamentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    return conciliacao.candidatosConciliacao(user.id, lancamentoId);
  });
}

/** Vincula o lançamento manual ao item escolhido do Despezzas. */
export async function conciliarLancamento(
  input: z.input<typeof conciliacao.entradaConciliacao>,
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await conciliacao.conciliarLancamento(user.id, input);
    refresh();
    return r;
  });
}

/** Desfaz a conciliação do lançamento (volta a ser manual). */
export async function desfazerConciliacao(lancamentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    await conciliacao.desfazerConciliacao(user.id, lancamentoId);
    refresh();
  });
}
