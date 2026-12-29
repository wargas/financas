"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "@financas/core/emprestimos/servico";
import type { EmprestimoEntrada } from "@financas/core/emprestimos/tipos";

export async function salvarEmprestimo(input: EmprestimoEntrada) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarEmprestimo(user.id, input);
    refresh();
  });
}

export async function excluirEmprestimo(id: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirEmprestimo(user.id, id);
    refresh();
  });
}

export async function marcarParcelas(input: {
  emprestimoId: number;
  numeros: number[];
  paga: boolean;
}) {
  return executar(async () => {
    const user = await requireUser();
    await servico.marcarParcelas(user.id, input);
    refresh();
  });
}
