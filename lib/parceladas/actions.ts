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

export async function moverParcela(input: {
  compraId: number;
  parcela: number;
  meses: number;
}) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.moverParcela(user.id, input);
    refresh();
    return r;
  });
}

export async function restaurarParcela(input: {
  compraId: number;
  parcela: number;
}) {
  return executar(async () => {
    const user = await requireUser();
    await servico.restaurarParcela(user.id, input);
    refresh();
  });
}

export async function marcarParcelaPaga(input: {
  compraId: number;
  parcela: number;
  paga: boolean;
}) {
  return executar(async () => {
    const user = await requireUser();
    await servico.marcarParcelaPaga(user.id, input);
    refresh();
  });
}
