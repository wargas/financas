"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";
import type { LancamentoInput } from "./tipos";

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
