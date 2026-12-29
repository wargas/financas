"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as duplicados from "@financas/core/lancamentos/duplicados";
import * as servico from "@financas/core/lancamentos/servico";
import type { LancamentoInput } from "@financas/core/lancamentos/tipos";

// Server actions da interface web: autenticam, delegam ao serviço e atualizam a tela.

export async function salvarLancamento(input: LancamentoInput) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarLancamento(user.id, input);
    refresh();
  });
}

export async function alternarPago(id: number, pago: boolean) {
  return executar(async () => {
    const user = await requireUser();
    await servico.alternarPago(user.id, id, pago);
    refresh();
  });
}

export async function excluirLancamento(id: number, escopo: "este" | "proximos" = "este") {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirLancamento(user.id, id, escopo);
    refresh();
  });
}

export async function alterarCategoriaEmLote(ids: number[], categoriaId: number) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.alterarCategoriaEmLote(user.id, ids, categoriaId);
    refresh();
    return r;
  });
}

export async function definirOrigemEmLote(ids: number[], origemId: string | null) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.definirOrigemEmLote(user.id, ids, origemId);
    refresh();
    return r;
  });
}

export async function alterarTagsEmLote(ids: number[], alteracao: { adicionar?: string[]; remover?: string[] }) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.alterarTagsEmLote(user.id, ids, alteracao);
    refresh();
    return r;
  });
}

export async function excluirEmLote(ids: number[]) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.excluirEmLote(user.id, ids);
    refresh();
    return r;
  });
}

export async function definirSemEfeitoEmLote(ids: number[], semEfeito: boolean) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.definirSemEfeitoEmLote(user.id, ids, semEfeito);
    refresh();
    return r;
  });
}

export async function unificarLancamentos(principalId: number, ids: number[]) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.unificarLancamentos(user.id, principalId, ids);
    refresh();
    return r;
  });
}

export async function ignorarDuplicados(ids: number[]) {
  return executar(async () => {
    const user = await requireUser();
    await duplicados.ignorarDuplicados(user.id, ids);
    refresh();
  });
}
