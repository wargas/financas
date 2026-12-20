"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";
import type { AssinaturaEntrada } from "./tipos";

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
