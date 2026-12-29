"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "@financas/core/assinaturas/servico";
import type { AssinaturaEntrada, LancamentoAssinaturasEntrada } from "@financas/core/assinaturas/tipos";

export async function salvarAssinatura(input: AssinaturaEntrada) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarAssinatura(user.id, input);
    refresh();
  });
}

export async function excluirAssinatura(id: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirAssinatura(user.id, id);
    refresh();
  });
}

export async function lancarAssinaturas(input: LancamentoAssinaturasEntrada) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.lancarAssinaturas(user.id, input);
    refresh();
    return r;
  });
}
