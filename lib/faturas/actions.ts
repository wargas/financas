"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as caixa from "./caixa";
import { faturasDoAno } from "./despezzas";

/** Consulta de novo no Despezzas as faturas do ano e guarda o resultado. */
export async function atualizarFaturas(ano: number) {
  return executar(async () => {
    await requireUser();
    const r = await faturasDoAno(ano, { atualizar: true });
    refresh();
    return { erro: r.erro };
  });
}

/** Lança a fatura no fluxo de caixa, ou atualiza o valor se o pagamento já estiver lá. */
export async function exportarFaturaParaCaixa(cartaoId: string, mes: string) {
  return executar(async () => {
    const user = await requireUser();
    const r = await caixa.exportarFaturaParaCaixa(user.id, cartaoId, mes);
    refresh();
    return r;
  });
}
