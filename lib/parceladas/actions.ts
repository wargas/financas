"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";
import type { CompraParceladaEntrada } from "./tipos";

export async function salvarCompraParcelada(input: CompraParceladaEntrada) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarCompraParcelada(user.id, input);
    refresh();
  });
}

export async function excluirCompraParcelada(id: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirCompraParcelada(user.id, id);
    refresh();
  });
}
