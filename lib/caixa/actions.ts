"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";
import type { MovimentoInput } from "./tipos";

export async function salvarMovimento(input: MovimentoInput) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarMovimento(user.id, input);
    refresh();
  });
}

export async function excluirMovimento(id: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirMovimento(user.id, id);
    refresh();
  });
}

export async function definirSaldoInicial(mes: string, valor: number | null) {
  return executar(async () => {
    const user = await requireUser();
    await servico.definirSaldoInicial(user.id, mes, valor);
    refresh();
  });
}

export async function copiarMovimentos(
  origem: string,
  destino: string,
  ids: number[],
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.copiarMovimentos(user.id, origem, destino, ids);
    refresh();
    return r;
  });
}

export async function adicionarLancamentosAoCaixa(ids: number[]) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.adicionarLancamentosAoCaixa(user.id, ids);
    refresh();
    return r;
  });
}
