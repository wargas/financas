"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";
import type { EmprestimoEntrada } from "./tipos";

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
