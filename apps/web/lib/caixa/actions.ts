"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "@financas/core/caixa/servico";
import type {
  AlteracaoMovimentosLote,
  FiltroCaixaPor,
  MovimentoInput,
  TransferenciaInput,
} from "@financas/core/caixa/tipos";

export async function salvarMovimento(input: MovimentoInput) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarMovimento(user.id, input);
    refresh();
  });
}

export async function salvarTransferencia(input: TransferenciaInput) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.salvarTransferencia(user.id, input);
    refresh();
    return r;
  });
}

export async function excluirMovimento(id: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirMovimento(user.id, id);
    refresh();
  });
}

export async function excluirMovimentos(ids: number[]) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.excluirMovimentos(user.id, ids);
    refresh();
    return r;
  });
}

export async function alterarMovimentosEmLote(
  ids: number[],
  alteracao: AlteracaoMovimentosLote,
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.alterarMovimentosEmLote(user.id, ids, alteracao);
    refresh();
    return r;
  });
}

export async function copiarMovimentos(
  origem: string,
  destino: string,
  ids: number[],
  por: FiltroCaixaPor = "data",
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.copiarMovimentos(
      user.id,
      origem,
      destino,
      ids,
      por,
    );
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
